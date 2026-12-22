import { Hono, type Context } from "hono"
import { z } from "zod"

import {
  IMAGE_LIMITS,
  type AdminImage,
  type AdminImagesResponse,
} from "../../shared/api"
import { auditStatement } from "../audit"
import type { UserEnv } from "../auth"
import { HttpError, parseBody } from "../http"
import { allowedExtension, extensionFor, sniffImage } from "../images"
import { serveImage } from "./product-images"

// Photos of a product (AD2-3): upload, describe, reorder, remove. Mounted
// under /api/admin, so the admin guard has run. Bytes go in R2 (the FILES
// bucket), the list and the alt text in product_images. The first photo is
// the cover.

export const adminProductImages = new Hono<UserEnv>()

type Ctx = Context<UserEnv>
const ID = /^[A-Za-z0-9_-]{1,64}$/
const MULTIPART_OVERHEAD = 64 * 1024
const TOO_BIG = "That photo is too big. The limit is 5 MB."
const BAD_FORM = 'Send the photo as form data in a field called "file".'

const alt = z
  .string()
  .trim()
  .min(1, "Describe the photo for people who can't see it.")
  .max(IMAGE_LIMITS.altMax, `Use up to ${IMAGE_LIMITS.altMax} characters.`)

type Row = { id: string; url: string; alt: string; r2Key: string | null }

const adminUrl = (r: Row) =>
  r.r2Key ? `/api/admin/product-images/${r.id}` : r.url

async function product(c: Ctx) {
  const id = c.req.param("id") ?? ""
  const hit = ID.test(id)
    ? await c.env.DB.prepare("SELECT id, status FROM products WHERE id = ?")
        .bind(id)
        .first<{ id: string; status: string }>()
    : null
  if (!hit) throw new HttpError(404, "That product doesn't exist.")
  return hit
}

async function rows(c: Ctx, productId: string) {
  const { results } = await c.env.DB.prepare(
    `SELECT id, url, alt, r2_key AS r2Key FROM product_images
      WHERE product_id = ? ORDER BY sort_order, id`
  )
    .bind(productId)
    .all<Row>()
  return results
}

async function list(c: Ctx, productId: string, status: 200 | 201 = 200) {
  const images = (await rows(c, productId)).map((r): AdminImage => ({
    id: r.id,
    url: adminUrl(r),
    alt: r.alt,
  }))
  return c.json<AdminImagesResponse>({ images }, status)
}

/** Reads the upload, never holding more than the limit: the declared size is
 *  checked first, then the bytes are counted as they arrive. */
async function readUpload(c: Ctx) {
  const maxBody = IMAGE_LIMITS.maxBytes + MULTIPART_OVERHEAD
  const header = c.req.header("Content-Length")
  if (!header) throw new HttpError(400, "The upload needs a Content-Length.")
  const length = Number(header)
  if (!Number.isFinite(length) || length < 0) {
    throw new HttpError(400, "The Content-Length isn't valid.")
  }
  if (length > maxBody) throw new HttpError(413, TOO_BIG)
  const type = c.req.header("Content-Type") ?? ""
  if (
    !c.req.raw.body ||
    !type.toLowerCase().startsWith("multipart/form-data")
  ) {
    throw new HttpError(400, BAD_FORM)
  }
  let received = 0
  const limited = c.req.raw.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength
        if (received > maxBody) controller.error(new HttpError(413, TOO_BIG))
        else controller.enqueue(chunk)
      },
    })
  )
  let form: FormData
  try {
    form = await new Response(limited, {
      headers: { "Content-Type": type },
    }).formData()
  } catch {
    throw new HttpError(
      received > maxBody ? 413 : 400,
      received > maxBody ? TOO_BIG : BAD_FORM
    )
  }
  const file = form.get("file")
  if (!file || typeof file === "string") throw new HttpError(400, BAD_FORM)
  if (file.size === 0) throw new HttpError(400, "That file is empty.")
  if (file.size > IMAGE_LIMITS.maxBytes) throw new HttpError(413, TOO_BIG)
  const parsed = alt.safeParse(form.get("alt"))
  if (!parsed.success) {
    throw new HttpError(
      400,
      parsed.error.issues[0]?.message ?? "Describe the photo."
    )
  }
  return { file, alt: parsed.data }
}

// GET /api/admin/products/:id/images
adminProductImages.get("/admin/products/:id/images", async (c) =>
  list(c, (await product(c)).id)
)

// GET /api/admin/product-images/:imageId: a photo as the admin sees it, a
// draft's included.
adminProductImages.get("/admin/product-images/:imageId", (c) =>
  serveImage(c.env, c.req.param("imageId"), { publicOnly: false })
)

// POST /api/admin/products/:id/images
adminProductImages.post("/admin/products/:id/images", async (c) => {
  const [owner, upload] = await Promise.all([product(c), readUpload(c)])
  if (!allowedExtension(upload.file.name)) {
    throw new HttpError(400, "Use a JPG, PNG or WebP photo.")
  }
  const bytes = new Uint8Array(await upload.file.arrayBuffer())
  const mime = sniffImage(bytes.subarray(0, 16))
  if (!mime) {
    throw new HttpError(
      400,
      "That file doesn't look like a JPG, PNG or WebP photo."
    )
  }
  const db = c.env.DB
  const id = crypto.randomUUID()
  const key = `products/${owner.id}/${id}.${extensionFor(mime)}`
  await c.env.FILES.put(key, bytes, { httpMetadata: { contentType: mime } })
  let created: number
  try {
    const [insert] = await db.batch([
      db
        .prepare(
          `INSERT INTO product_images (id, product_id, url, alt, sort_order, r2_key)
           SELECT ?1, ?2, ?3, ?4,
                  COALESCE((SELECT MAX(sort_order) FROM product_images WHERE product_id = ?2), 0) + 1, ?5
            WHERE (SELECT COUNT(*) FROM product_images WHERE product_id = ?2) < ?6`
        )
        .bind(
          id,
          owner.id,
          `/api/product-images/${id}`,
          upload.alt,
          key,
          IMAGE_LIMITS.maxPerProduct
        ),
      auditStatement(db, c.get("user"), {
        action: "product.image_add",
        entity: "product",
        entityId: owner.id,
        after: { imageId: id, alt: upload.alt },
      }),
    ])
    created = insert?.meta.changes ?? 0
  } catch (error) {
    await c.env.FILES.delete(key)
    throw error
  }
  if (created === 0) {
    await c.env.FILES.delete(key) // no object without a row
    throw new HttpError(
      409,
      `A product can have up to ${IMAGE_LIMITS.maxPerProduct} photos.`
    )
  }
  return list(c, owner.id, 201)
})

// PATCH /api/admin/products/:id/images/:imageId { alt }
adminProductImages.patch("/admin/products/:id/images/:imageId", async (c) => {
  const [owner, body] = await Promise.all([
    product(c),
    parseBody(c.req.raw, z.object({ alt })),
  ])
  const imageId = c.req.param("imageId")
  const current = ID.test(imageId)
    ? await c.env.DB.prepare(
        "SELECT alt FROM product_images WHERE id = ? AND product_id = ?"
      )
        .bind(imageId, owner.id)
        .first<{ alt: string }>()
    : null
  if (!current) throw new HttpError(404, "That photo doesn't exist.")
  if (current.alt !== body.alt) {
    const db = c.env.DB
    await db.batch([
      db
        .prepare(
          "UPDATE product_images SET alt = ? WHERE id = ? AND product_id = ?"
        )
        .bind(body.alt, imageId, owner.id),
      auditStatement(db, c.get("user"), {
        action: "product.image_alt",
        entity: "product",
        entityId: owner.id,
        before: { imageId, alt: current.alt },
        after: { imageId, alt: body.alt },
      }),
    ])
  }
  return list(c, owner.id)
})

// PUT /api/admin/products/:id/images/order { ids }: the first is the cover.
adminProductImages.put("/admin/products/:id/images/order", async (c) => {
  const [owner, body] = await Promise.all([
    product(c),
    parseBody(
      c.req.raw,
      z.object({
        ids: z
          .array(z.string().regex(ID))
          .min(1)
          .max(IMAGE_LIMITS.maxPerProduct),
      })
    ),
  ])
  const now = (await rows(c, owner.id)).map((r) => r.id)
  const nowSet = new Set(now)
  const same =
    body.ids.length === now.length &&
    new Set(body.ids).size === body.ids.length &&
    body.ids.every((id) => nowSet.has(id))
  if (!same)
    throw new HttpError(409, "The photos changed. Reload and try again.")
  if (!body.ids.every((id, i) => id === now[i])) {
    const db = c.env.DB
    await db.batch([
      ...body.ids.map((id, i) =>
        db
          .prepare(
            "UPDATE product_images SET sort_order = ? WHERE id = ? AND product_id = ?"
          )
          .bind(i + 1, id, owner.id)
      ),
      auditStatement(
        db,
        c.get("user"),
        {
          action: "product.image_order",
          entity: "product",
          entityId: owner.id,
          before: { order: now },
          after: { order: body.ids },
        },
        { onlyIfChanged: false }
      ),
    ])
  }
  return list(c, owner.id)
})

// DELETE /api/admin/products/:id/images/:imageId
adminProductImages.delete("/admin/products/:id/images/:imageId", async (c) => {
  const owner = await product(c)
  const imageId = c.req.param("imageId")
  const current = ID.test(imageId)
    ? ((await rows(c, owner.id)).find((r) => r.id === imageId) ?? null)
    : null
  if (!current) throw new HttpError(404, "That photo doesn't exist.")
  const db = c.env.DB
  const [removed] = await db.batch([
    // A published product keeps at least one photo (checked in the write).
    db
      .prepare(
        `DELETE FROM product_images
          WHERE id = ?1 AND product_id = ?2
            AND ((SELECT status FROM products WHERE id = ?2) != 'active'
                 OR (SELECT COUNT(*) FROM product_images WHERE product_id = ?2) > 1)`
      )
      .bind(imageId, owner.id),
    auditStatement(db, c.get("user"), {
      action: "product.image_remove",
      entity: "product",
      entityId: owner.id,
      before: { imageId, alt: current.alt },
    }),
  ])
  if ((removed?.meta.changes ?? 0) === 0) {
    throw new HttpError(
      409,
      "A published product needs a photo. Unpublish it first."
    )
  }
  // The row is gone first; if this fails the object is only left over.
  if (current.r2Key) await c.env.FILES.delete(current.r2Key).catch(() => {})
  return list(c, owner.id)
})
