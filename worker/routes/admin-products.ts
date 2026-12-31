import { Hono } from "hono"
import { z } from "zod"

import {
  ADMIN_PRODUCT_SORTS,
  BULK_MAX,
  HEALTH_MAX_GROUPS,
  LIMITS,
  LOW_STOCK,
  PRODUCT_STATUSES,
  type AdminProductListResponse,
  type CatalogueHealthResponse,
  type AdminProductRow,
  type AdminProductSort,
  type BulkStatusResponse,
  type ProductStatus,
} from "../../shared/api"
import { auditStatement } from "../audit"
import type { UserEnv } from "../auth"
import { parseBody, parseQuery } from "../http"
import { ADMIN_SEARCH_JOINS, buildSearch, parseTerms } from "../search"

// The admin's view of the catalogue: every status, and the fields the shop
// never shows (SKU, stock, drafts). Mounted under /api/admin, so the admin
// guard (worker/routes/admin.ts) has already run.

export const adminProducts = new Hono<UserEnv>()

const SLUG = /^[a-z0-9-]{1,60}$/
const ID = /^[A-Za-z0-9_-]{1,64}$/

const whole = z
  .string()
  .regex(/^\d+$/, "Use a whole number.")
  .transform(Number)
  .pipe(z.number().int().min(0).max(LIMITS.maxPage))

const listQuery = z.object({
  q: z.string().trim().max(LIMITS.searchText).optional(),
  status: z.enum(PRODUCT_STATUSES).optional(),
  category: z.string().regex(SLUG, "Use a category slug.").optional(),
  stock: z.enum(["out", "low", "in"]).optional(),
  missing: z.enum(["photo", "description"]).optional(),
  sort: z.enum(ADMIN_PRODUCT_SORTS).optional(),
  page: whole.pipe(z.number().min(1)).default(1),
  pageSize: whole
    .pipe(z.number().min(1).max(LIMITS.pageSize))
    .default(LIMITS.defaultPageSize),
})

// Fixed strings only: the sort the client names picks one, it never writes SQL.
const ORDER: Record<AdminProductSort, string> = {
  updated: "p.updated_at DESC, p.id",
  newest: "p.created_at DESC, p.id",
  name: "p.name COLLATE NOCASE ASC, p.id",
  "price-asc": "COALESCE(p.sale_price, p.price) ASC, p.id",
  "price-desc": "COALESCE(p.sale_price, p.price) DESC, p.id",
  "stock-asc": "p.stock ASC, p.name COLLATE NOCASE, p.id",
  "stock-desc": "p.stock DESC, p.name COLLATE NOCASE, p.id",
}

const NO_PHOTO =
  "NOT EXISTS (SELECT 1 FROM product_images i WHERE i.product_id = p.id)"

// GET /api/admin/products
adminProducts.get("/admin/products", async (c) => {
  const q = parseQuery(c.req.query(), listQuery)
  const db = c.env.DB

  const where: string[] = []
  const params: unknown[] = []
  if (q.status) {
    where.push("p.status = ?")
    params.push(q.status)
  }
  if (q.category) {
    const category = await db
      .prepare("SELECT id FROM categories WHERE slug = ?")
      .bind(q.category)
      .first<{ id: string }>()
    // A category that doesn't exist matches nothing (not an error: a link
    // to a category that was just renamed shouldn't break the page).
    if (!category) where.push("0 = 1")
    else {
      where.push(
        "(p.category_id = ? OR p.category_id IN (SELECT id FROM categories WHERE parent_id = ?))"
      )
      params.push(category.id, category.id)
    }
  }
  if (q.stock === "out") where.push("p.stock = 0")
  if (q.stock === "low") {
    where.push("p.stock > 0 AND p.stock <= ?")
    params.push(LOW_STOCK)
  }
  if (q.stock === "in") {
    where.push("p.stock > ?")
    params.push(LOW_STOCK)
  }
  if (q.missing === "photo") where.push(NO_PHOTO)
  if (q.missing === "description") where.push("TRIM(p.description) = ''")

  const search = q.q ? buildSearch(parseTerms(q.q)) : null
  if (search) {
    where.push(`(${search.where})`)
    params.push(...search.whereParams)
  }
  const from = search ? `products p ${ADMIN_SEARCH_JOINS}` : "products p"
  const order =
    q.sort === undefined && search
      ? {
          sql: `${search.score} DESC, p.updated_at DESC, p.id`,
          params: search.scoreParams,
        }
      : { sql: ORDER[q.sort ?? "updated"], params: [] }
  const whereSql = where.length ? where.join(" AND ") : "1 = 1"
  const offset = (q.page - 1) * q.pageSize

  const [list, total, counts] = await db.batch([
    db
      .prepare(
        `SELECT p.id, p.slug, p.sku, p.name, p.status, p.price,
                p.sale_price AS salePrice, p.stock, p.category_id AS categoryId,
                (SELECT c.name FROM categories c WHERE c.id = p.category_id) AS categoryName,
                (SELECT i.url FROM product_images i WHERE i.product_id = p.id
                  ORDER BY i.sort_order, i.id LIMIT 1) AS imageUrl,
                (SELECT COUNT(*) FROM product_images i WHERE i.product_id = p.id) AS imageCount,
                TRIM(p.description) != '' AS hasDescription,
                p.updated_at AS updatedAt
           FROM ${from}
          WHERE ${whereSql}
          ORDER BY ${order.sql}
          LIMIT ? OFFSET ?`
      )
      .bind(...params, ...order.params, q.pageSize, offset),
    db
      .prepare(`SELECT COUNT(*) AS total FROM ${from} WHERE ${whereSql}`)
      .bind(...params),
    db.prepare("SELECT status, COUNT(*) AS n FROM products GROUP BY status"),
  ])

  const byStatus: Record<ProductStatus | "all", number> = {
    all: 0,
    draft: 0,
    active: 0,
    archived: 0,
  }
  for (const row of (counts?.results ?? []) as {
    status: ProductStatus
    n: number
  }[]) {
    byStatus[row.status] = row.n
    byStatus.all += row.n
  }
  const products = (list?.results ?? []) as (Omit<
    AdminProductRow,
    "hasDescription"
  > & { hasDescription: number })[]
  const body: AdminProductListResponse = {
    products: products.map((p) => ({
      ...p,
      hasDescription: p.hasDescription === 1,
    })),
    total: (total?.results[0] as { total: number } | undefined)?.total ?? 0,
    page: q.page,
    pageSize: q.pageSize,
    counts: byStatus,
  }
  return c.json(body)
})

// GET /api/admin/products/health
adminProducts.get("/admin/products/health", async (c) => {
  const db = c.env.DB
  // Names match whatever their case and outer spaces.
  const KEY = "LOWER(TRIM(name))"
  const [counts, members] = await db.batch([
    db.prepare(
      `SELECT
         (SELECT COUNT(*) FROM products p WHERE ${NO_PHOTO}) AS noPhoto,
         (SELECT COUNT(*) FROM products WHERE TRIM(description) = '') AS noDescription,
         (SELECT COUNT(*) FROM (SELECT 1 FROM products WHERE status != 'archived'
            GROUP BY ${KEY} HAVING COUNT(*) > 1)) AS duplicateGroups`
    ),
    db
      .prepare(
        `SELECT id, name, sku, status, ${KEY} AS k FROM products
          WHERE status != 'archived' AND ${KEY} IN (
            SELECT ${KEY} FROM products WHERE status != 'archived'
             GROUP BY ${KEY} HAVING COUNT(*) > 1 ORDER BY ${KEY} LIMIT ?)
          ORDER BY k, created_at, id`
      )
      .bind(HEALTH_MAX_GROUPS),
  ])
  const total = counts?.results[0] as
    | { noPhoto: number; noDescription: number; duplicateGroups: number }
    | undefined
  const rows = (members?.results ?? []) as {
    id: string
    name: string
    sku: string
    status: ProductStatus
    k: string
  }[]
  // Rows come sorted by name key, so each group is one run of rows.
  const duplicateNames: CatalogueHealthResponse["duplicateNames"] = []
  let key: string | null = null
  for (const { k, id, name, sku, status } of rows) {
    if (k !== key) {
      duplicateNames.push({ name: name.trim(), products: [] })
      key = k
    }
    duplicateNames.at(-1)?.products.push({ id, name, sku, status })
  }
  return c.json<CatalogueHealthResponse>({
    noPhoto: total?.noPhoto ?? 0,
    noDescription: total?.noDescription ?? 0,
    duplicateGroups: total?.duplicateGroups ?? 0,
    duplicateNames,
  })
})

const bulkSchema = z.object({
  ids: z
    .array(z.string().regex(ID))
    .min(1, "Choose at least one product.")
    .max(BULK_MAX, `Choose up to ${BULK_MAX} products at a time.`),
  status: z.enum(PRODUCT_STATUSES),
  // Undo only moves products still in the status the first change gave them.
  onlyFrom: z.enum(PRODUCT_STATUSES).optional(),
})

// POST /api/admin/products/status
adminProducts.post("/admin/products/status", async (c) => {
  const body = await parseBody(c.req.raw, bulkSchema)
  const db = c.env.DB
  const ids = [...new Set(body.ids)]
  const actor = c.get("user")
  const now = new Date().toISOString()

  const marks = ids.map(() => "?").join(", ")
  const { results: before } = await db
    .prepare(
      `SELECT id, name, status, TRIM(description) != '' AS hasDescription,
              EXISTS (SELECT 1 FROM product_images i WHERE i.product_id = products.id) AS hasPhoto
         FROM products WHERE id IN (${marks})`
    )
    .bind(...ids)
    .all<{
      id: string
      name: string
      status: ProductStatus
      hasDescription: number
      hasPhoto: number
    }>()
  const wanted = before.filter(
    (row) =>
      row.status !== body.status &&
      (body.onlyFrom === undefined || row.status === body.onlyFrom)
  )

  // A product goes live only with a description and a photo. The write below
  // checks both again.
  const publishing = body.status === "active"
  const blocked = publishing
    ? wanted.filter((r) => !r.hasDescription || !r.hasPhoto)
    : []
  const blockedIds = new Set(blocked.map((r) => r.id))
  const moving = wanted.filter((r) => !blockedIds.has(r.id))

  // The write only matches a product that is still in the status we read, so
  // a change made in between is neither overwritten nor recorded twice.
  const statements = moving.flatMap((row) => [
    db
      .prepare(
        "UPDATE products SET status = ?, updated_at = ? WHERE id = ? AND status = ? AND (? = 0 OR (TRIM(description) != '' AND EXISTS (SELECT 1 FROM product_images i WHERE i.product_id = products.id)))"
      )
      .bind(body.status, now, row.id, row.status, publishing ? 1 : 0),
    auditStatement(db, actor, {
      action: `product.${body.status === "active" ? "publish" : body.status === "draft" ? "unpublish" : "archive"}`,
      entity: "product",
      entityId: row.id,
      before: { status: row.status },
      after: { status: body.status },
    }),
  ])
  const results = statements.length ? await db.batch(statements) : []
  const changed = moving.filter(
    (_, i) => (results[i * 2]?.meta.changes ?? 0) > 0
  )
  return c.json<BulkStatusResponse>({
    changed: changed.map((row) => ({ id: row.id, from: row.status })),
    blocked: blocked.map((row) => ({
      id: row.id,
      name: row.name,
      reason: `Add ${[!row.hasDescription && "a description", !row.hasPhoto && "a photo"].filter(Boolean).join(" and ")} first.`,
    })),
  })
})
