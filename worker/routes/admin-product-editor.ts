import { Hono, type Context } from "hono"
import { z } from "zod"

import {
  LIMITS,
  MAX_STOCK,
  PRODUCT_LIMITS,
  STOCK_REASONS,
  type AdminProduct,
  type ProductStatus,
} from "../../shared/api"
import { auditStatement } from "../audit"
import type { UserEnv } from "../auth"
import { HttpError, parseBody } from "../http"
import { slugFor } from "./admin-categories"

// The product editor (AD2-2): open one product, add a new draft, save the
// whole form. Mounted under /api/admin, so the admin guard has run.
//
// Saving is guarded by the revision (updated_at) the page read, so two admins
// never overwrite each other. The change and its audit row go in one batch.
// Status is not set here: Publish, Unpublish and Archive have their own
// route, which also checks that a product can go live.

export const adminProductEditor = new Hono<UserEnv>()

type Ctx = Context<UserEnv>
const ID = /^[A-Za-z0-9_-]{1,64}$/
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const SKU = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const L = PRODUCT_LIMITS

const text = (max: number, label: string) =>
  z.string().trim().max(max, `${label} can be up to ${max} characters.`)
// Optional text: empty becomes null.
const optional = (max: number, label: string) =>
  text(max, label)
    .nullable()
    .transform((v) => (v === "" || v === null ? null : v))
const price = z
  .number()
  .int("Enter a whole number of rupees.")
  .min(1, "The price must be at least 1.")
  .max(LIMITS.maxPrice, `The price can be up to ${LIMITS.maxPrice}.`)

const base = z.object({
  name: text(L.name, "The name").min(1, "Enter a name."),
  sku: z
    .string()
    .trim()
    .min(1, "Enter a SKU.")
    .max(L.sku, `The SKU can be up to ${L.sku} characters.`)
    .regex(SKU, "The SKU uses letters, numbers, dots, dashes and underscores."),
  description: text(L.description, "The description"),
  categoryId: z.string().regex(ID, "Choose a category."),
  price,
  salePrice: price.nullable(),
  material: optional(L.text, "Material"),
  color: optional(L.text, "Colour"),
  size: optional(L.text, "Size"),
  isFeatured: z.boolean(),
  isBestseller: z.boolean(),
  seoTitle: optional(L.seoTitle, "The search title"),
  seoDescription: optional(L.seoDescription, "The search description"),
})
const stock = z.number().int().min(0).max(MAX_STOCK)
const slug = z
  .string()
  .trim()
  .max(L.slug)
  .regex(SLUG, "Use lower-case letters, numbers and single dashes.")

const SALE_RULE = {
  message: "The discounted price must be lower than the price.",
  path: ["salePrice"],
}
const saleOk = (v: { price: number; salePrice: number | null }) =>
  v.salePrice === null || v.salePrice < v.price

const createSchema = base
  .extend({ slug: slug.optional().or(z.literal("")), stock })
  .refine(saleOk, SALE_RULE)
const updateSchema = base
  .extend({
    slug,
    stock,
    reason: z.enum(STOCK_REASONS).default("correction"),
    updatedAt: z.string().min(1).max(40),
  })
  .refine(saleOk, SALE_RULE)

type DbRow = {
  id: string
  slug: string
  sku: string
  name: string
  description: string
  categoryId: string
  price: number
  salePrice: number | null
  stock: number
  material: string | null
  color: string | null
  size: string | null
  isFeatured: number
  isBestseller: number
  status: ProductStatus
  seoTitle: string | null
  seoDescription: string | null
  imageCount: number
  updatedAt: string
}

async function readOne(c: Ctx, id: string): Promise<AdminProduct> {
  if (!ID.test(id)) throw new HttpError(404, "That product doesn't exist.")
  const r = await c.env.DB.prepare(
    `SELECT p.id, p.slug, p.sku, p.name, p.description, p.category_id AS categoryId,
            p.price, p.sale_price AS salePrice, p.stock, p.material, p.color, p.size,
            p.is_featured AS isFeatured, p.is_bestseller AS isBestseller, p.status,
            p.seo_title AS seoTitle, p.seo_description AS seoDescription,
            (SELECT COUNT(*) FROM product_images i WHERE i.product_id = p.id) AS imageCount,
            p.updated_at AS updatedAt
       FROM products p WHERE p.id = ?`
  )
    .bind(id)
    .first<DbRow>()
  if (!r) throw new HttpError(404, "That product doesn't exist.")
  return {
    ...r,
    isFeatured: r.isFeatured === 1,
    isBestseller: r.isBestseller === 1,
  }
}

async function categoryExists(c: Ctx, id: string) {
  const hit = await c.env.DB.prepare(
    "SELECT 1 AS found FROM categories WHERE id = ?"
  )
    .bind(id)
    .first()
  if (!hit) throw new HttpError(400, "That category doesn't exist.")
}

/** Names the field that clashed when a UNIQUE rule refused the write. */
function clash(error: unknown): never {
  const message = String(error)
  if (message.includes("products.sku")) {
    throw new HttpError(409, "Another product already uses that SKU.")
  }
  if (message.includes("products.slug")) {
    throw new HttpError(409, "Another product already uses that web address.")
  }
  throw error
}

/** Only the fields that differ, for the audit row. */
function diff(before: Record<string, unknown>, after: Record<string, unknown>) {
  const b: Record<string, unknown> = {}
  const a: Record<string, unknown> = {}
  for (const key of Object.keys(after)) {
    if (before[key] !== after[key]) {
      b[key] = before[key]
      a[key] = after[key]
    }
  }
  return { before: b, after: a }
}

const FIELDS = [
  "name",
  "sku",
  "slug",
  "description",
  "categoryId",
  "price",
  "salePrice",
  "stock",
  "material",
  "color",
  "size",
  "isFeatured",
  "isBestseller",
  "seoTitle",
  "seoDescription",
] as const

// GET /api/admin/products/:id
adminProductEditor.get("/admin/products/:id", async (c) =>
  c.json<AdminProduct>(await readOne(c, c.req.param("id")))
)

// POST /api/admin/products: a new draft.
adminProductEditor.post("/admin/products", async (c) => {
  const body = await parseBody(c.req.raw, createSchema)
  await categoryExists(c, body.categoryId)
  const db = c.env.DB
  const actor = c.get("user")
  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  const address = body.slug || slugFor(body.name) || slugFor(body.sku)
  if (!SLUG.test(address)) {
    throw new HttpError(400, "Check the web address: use letters and numbers.")
  }
  // The name's address is taken: add the SKU, which is unique.
  const taken = await db
    .prepare("SELECT 1 AS found FROM products WHERE slug = ?")
    .bind(address)
    .first()
  const finalSlug =
    taken && !body.slug
      ? `${address}-${slugFor(body.sku)}`.slice(0, L.slug)
      : address

  const statements = [
    db
      .prepare(
        `INSERT INTO products (id, slug, sku, name, description, category_id, price,
           sale_price, material, color, size, stock, is_featured, is_bestseller,
           status, seo_title, seo_description, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?)`
      )
      .bind(
        id,
        finalSlug,
        body.sku,
        body.name,
        body.description,
        body.categoryId,
        body.price,
        body.salePrice,
        body.material,
        body.color,
        body.size,
        body.stock,
        body.isFeatured ? 1 : 0,
        body.isBestseller ? 1 : 0,
        body.seoTitle,
        body.seoDescription,
        now,
        now
      ),
    auditStatement(db, actor, {
      action: "product.create",
      entity: "product",
      entityId: id,
      after: {
        sku: body.sku,
        name: body.name,
        price: body.price,
        status: "draft",
      },
    }),
  ]
  if (body.stock > 0) {
    statements.push(
      db
        .prepare(
          `INSERT INTO stock_movements (id, product_id, delta, stock_after, reason, actor_id)
           SELECT ?, ?, ?, ?, 'received', ? WHERE changes() > 0`
        )
        .bind(crypto.randomUUID(), id, body.stock, body.stock, actor.id)
    )
  }
  try {
    await db.batch(statements)
  } catch (error) {
    clash(error)
  }
  return c.json<AdminProduct>(await readOne(c, id), 201)
})

// PUT /api/admin/products/:id: the whole form.
adminProductEditor.put("/admin/products/:id", async (c) => {
  const body = await parseBody(c.req.raw, updateSchema)
  const [current] = await Promise.all([
    readOne(c, c.req.param("id")),
    categoryExists(c, body.categoryId),
  ])
  const db = c.env.DB
  const actor = c.get("user")
  const now = new Date().toISOString()

  const before: Record<string, unknown> = Object.fromEntries(
    FIELDS.map((k) => [k, current[k]])
  )
  const after: Record<string, unknown> = Object.fromEntries(
    FIELDS.map((k) => [k, body[k]])
  )
  const changes = diff(before, after)
  if (Object.keys(changes.after).length === 0) {
    // Nothing differs: no write, no audit row.
    return c.json<AdminProduct>(current)
  }
  // A product that is live can't lose its description.
  if (current.status === "active" && body.description === "") {
    throw new HttpError(
      400,
      "A published product needs a description. Unpublish it first."
    )
  }

  const statements = [
    db
      .prepare(
        `UPDATE products SET slug = ?, sku = ?, name = ?, description = ?, category_id = ?,
                price = ?, sale_price = ?, material = ?, color = ?, size = ?, stock = ?,
                is_featured = ?, is_bestseller = ?, seo_title = ?, seo_description = ?,
                updated_at = ?
          WHERE id = ? AND updated_at = ?`
      )
      .bind(
        body.slug,
        body.sku,
        body.name,
        body.description,
        body.categoryId,
        body.price,
        body.salePrice,
        body.material,
        body.color,
        body.size,
        body.stock,
        body.isFeatured ? 1 : 0,
        body.isBestseller ? 1 : 0,
        body.seoTitle,
        body.seoDescription,
        now,
        current.id,
        body.updatedAt
      ),
    auditStatement(db, actor, {
      action: "product.update",
      entity: "product",
      entityId: current.id,
      ...changes,
    }),
  ]
  const delta = body.stock - current.stock
  if (delta !== 0) {
    statements.push(
      db
        .prepare(
          `INSERT INTO stock_movements (id, product_id, delta, stock_after, reason, actor_id)
           SELECT ?, ?, ?, ?, ?, ? WHERE changes() > 0`
        )
        .bind(
          crypto.randomUUID(),
          current.id,
          delta,
          body.stock,
          body.reason,
          actor.id
        )
    )
  }
  let results: D1Result[]
  try {
    results = await db.batch(statements)
  } catch (error) {
    clash(error)
  }
  if ((results[0]?.meta.changes ?? 0) === 0) {
    throw new HttpError(
      409,
      "Someone else changed this product. Reload to see their changes."
    )
  }
  return c.json<AdminProduct>(await readOne(c, current.id))
})
