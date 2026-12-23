import { Hono } from "hono"

import { HttpError, type AppEnv } from "../http"

// Serves a product photo from R2. The public route shows a photo only while
// its product is published; the admin route (mounted under /api/admin) shows
// drafts too. Ids are random and a photo never changes, so it caches well.

export const productImages = new Hono<AppEnv>()

const ID = /^[A-Za-z0-9_-]{1,64}$/
const SAFE = new Set(["image/jpeg", "image/png", "image/webp"])

export async function serveImage(
  env: Env,
  imageId: string,
  { publicOnly }: { publicOnly: boolean }
) {
  const row = ID.test(imageId)
    ? await env.DB.prepare(
        `SELECT i.r2_key AS key, p.status
           FROM product_images i JOIN products p ON p.id = i.product_id
          WHERE i.id = ? AND i.r2_key IS NOT NULL`
      )
        .bind(imageId)
        .first<{ key: string; status: string }>()
    : null
  if (!row || (publicOnly && row.status !== "active")) {
    throw new HttpError(404, "That photo isn't available.")
  }
  const object = await env.FILES.get(row.key)
  const type = object?.httpMetadata?.contentType ?? ""
  if (!object || !SAFE.has(type)) {
    throw new HttpError(404, "That photo isn't available.")
  }
  return new Response(object.body, {
    headers: {
      "Content-Type": type,
      "Content-Length": String(object.size),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": publicOnly
        ? "public, max-age=86400, stale-while-revalidate=604800"
        : "private, no-store",
    },
  })
}

// GET /api/product-images/:imageId
productImages.get("/product-images/:imageId", (c) =>
  serveImage(c.env, c.req.param("imageId"), { publicOnly: true })
)
