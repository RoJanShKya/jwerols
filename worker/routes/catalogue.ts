import { Hono } from "hono"
import { z } from "zod"

import {
  LIMITS,
  PRODUCT_SORTS,
  type CategoriesResponse,
  type ProductCard,
  type ProductDetail,
  type ProductListResponse,
  type ProductSort,
} from "../../shared/api"
import { HttpError, parseQuery, type AppEnv } from "../http"

// Public catalogue reads: categories and the product list. No sign-in needed,
// and only products with status "active" are ever shown. Everything the
// client sends is validated here; prices and stock come from the database.

export const catalogue = new Hono<AppEnv>()

// Public data, the same for everyone: a short cache keeps repeat visits and
// the database cheap. Prices and stock are checked again server-side at
// checkout, so a 30 second delay never decides what someone pays.
const PUBLIC_CACHE = "public, max-age=30, stale-while-revalidate=120"

// GET /api/categories
catalogue.get("/categories", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT c.id, c.slug, c.name, c.parent_id AS parentId,
            (SELECT COUNT(*) FROM products p
              WHERE p.status = 'active'
                AND (p.category_id = c.id
                     OR p.category_id IN (SELECT id FROM categories WHERE parent_id = c.id))
            ) AS productCount
       FROM categories c
      ORDER BY c.sort_order, c.name`
  ).all<{
    id: string
    slug: string
    name: string
    parentId: string | null
    productCount: number
  }>()
  c.header("Cache-Control", PUBLIC_CACHE)
  return c.json<CategoriesResponse>({ categories: results })
})

const whole = (max: number) =>
  z
    .string()
    .regex(/^\d+$/, "Use a whole number.")
    .transform(Number)
    .pipe(z.number().int().min(0).max(max))

const text = z.string().trim().min(1).max(LIMITS.filterText)

const listQuery = z.object({
  category: z
    .string()
    .regex(/^[a-z0-9-]{1,60}$/, "Use a category slug.")
    .optional(),
  sort: z
    .enum(PRODUCT_SORTS as [ProductSort, ...ProductSort[]])
    .default("newest"),
  minPrice: whole(LIMITS.maxPrice).optional(),
  maxPrice: whole(LIMITS.maxPrice).optional(),
  material: text.optional(),
  color: text.optional(),
  inStock: z.literal("1").optional(),
  // The shop's own groupings, for the home page rows.
  collection: z.enum(["bestseller", "featured"]).optional(),
  page: whole(LIMITS.maxPage).pipe(z.number().min(1)).default(1),
  pageSize: whole(LIMITS.pageSize)
    .pipe(z.number().min(1))
    .default(LIMITS.defaultPageSize),
})

// The price a shopper pays.
const EFFECTIVE_PRICE = "COALESCE(p.sale_price, p.price)"

const ORDER: Record<ProductSort, string> = {
  newest: "p.created_at DESC, p.id",
  popular: "p.is_bestseller DESC, p.is_featured DESC, p.created_at DESC, p.id",
  "price-asc": `${EFFECTIVE_PRICE} ASC, p.id`,
  "price-desc": `${EFFECTIVE_PRICE} DESC, p.id`,
  discount: `((p.price - ${EFFECTIVE_PRICE}) * 100.0 / MAX(p.price, 1)) DESC, p.created_at DESC, p.id`,
}

// GET /api/products
catalogue.get("/products", async (c) => {
  const q = parseQuery(c.req.query(), listQuery)
  if (
    q.minPrice !== undefined &&
    q.maxPrice !== undefined &&
    q.minPrice > q.maxPrice
  ) {
    throw new HttpError(400, 'Check "minPrice": it is higher than the maximum.')
  }

  // The category and everything under it (the tree is two levels deep).
  const scope: string[] = ["p.status = 'active'"]
  const scopeParams: unknown[] = []
  if (q.category) {
    const category = await c.env.DB.prepare(
      "SELECT id FROM categories WHERE slug = ?"
    )
      .bind(q.category)
      .first<{ id: string }>()
    if (!category) throw new HttpError(404, "That category doesn't exist.")
    scope.push(
      "(p.category_id = ? OR p.category_id IN (SELECT id FROM categories WHERE parent_id = ?))"
    )
    scopeParams.push(category.id, category.id)
  }

  const where = [...scope]
  const params = [...scopeParams]
  if (q.minPrice !== undefined) {
    where.push(`${EFFECTIVE_PRICE} >= ?`)
    params.push(q.minPrice)
  }
  if (q.maxPrice !== undefined) {
    where.push(`${EFFECTIVE_PRICE} <= ?`)
    params.push(q.maxPrice)
  }
  if (q.material) {
    where.push("p.material = ? COLLATE NOCASE")
    params.push(q.material)
  }
  if (q.color) {
    where.push("p.color = ? COLLATE NOCASE")
    params.push(q.color)
  }
  if (q.inStock) where.push("p.stock > 0")
  if (q.collection === "bestseller") where.push("p.is_bestseller = 1")
  if (q.collection === "featured") where.push("p.is_featured = 1")
  const whereSql = where.join(" AND ")
  const scopeSql = scope.join(" AND ")

  const offset = (q.page - 1) * q.pageSize
  const db = c.env.DB
  const [list, count, materials, colors, prices] = await db.batch([
    db
      .prepare(
        `SELECT p.id, p.slug, p.name, p.price, p.sale_price AS salePrice,
                (SELECT i.url FROM product_images i WHERE i.product_id = p.id
                  ORDER BY i.sort_order, i.id LIMIT 1) AS imageUrl,
                COALESCE((SELECT i.alt FROM product_images i WHERE i.product_id = p.id
                  ORDER BY i.sort_order, i.id LIMIT 1), '') AS imageAlt,
                p.stock > 0 AS inStock,
                (SELECT c2.slug FROM categories c2 WHERE c2.id = p.category_id) AS categorySlug
           FROM products p
          WHERE ${whereSql}
          ORDER BY ${ORDER[q.sort]}
          LIMIT ? OFFSET ?`
      )
      .bind(...params, q.pageSize, offset),
    db
      .prepare(`SELECT COUNT(*) AS total FROM products p WHERE ${whereSql}`)
      .bind(...params),
    db
      .prepare(
        `SELECT MIN(p.material) AS value FROM products p
          WHERE ${scopeSql} AND p.material IS NOT NULL
          GROUP BY p.material COLLATE NOCASE
          ORDER BY p.material COLLATE NOCASE`
      )
      .bind(...scopeParams),
    db
      .prepare(
        `SELECT MIN(p.color) AS value FROM products p
          WHERE ${scopeSql} AND p.color IS NOT NULL
          GROUP BY p.color COLLATE NOCASE
          ORDER BY p.color COLLATE NOCASE`
      )
      .bind(...scopeParams),
    db
      .prepare(
        `SELECT MIN(${EFFECTIVE_PRICE}) AS minPrice, MAX(${EFFECTIVE_PRICE}) AS maxPrice
           FROM products p WHERE ${scopeSql}`
      )
      .bind(...scopeParams),
  ])

  type Row = Omit<ProductCard, "inStock"> & { inStock: number }
  const products = (list.results as Row[]).map((row): ProductCard => ({
    ...row,
    inStock: row.inStock === 1,
  }))
  const range = (prices.results[0] ?? {}) as {
    minPrice: number | null
    maxPrice: number | null
  }
  c.header("Cache-Control", PUBLIC_CACHE)
  return c.json<ProductListResponse>({
    products,
    total: (count.results[0] as { total: number }).total,
    page: q.page,
    pageSize: q.pageSize,
    facets: {
      materials: (materials.results as { value: string }[]).map((r) => r.value),
      colors: (colors.results as { value: string }[]).map((r) => r.value),
      minPrice: range.minPrice ?? null,
      maxPrice: range.maxPrice ?? null,
    },
  })
})

// Shared by the list and the "related" row on a product page.
const CARD_FIELDS = `p.id, p.slug, p.name, p.price, p.sale_price AS salePrice,
  (SELECT i.url FROM product_images i WHERE i.product_id = p.id
    ORDER BY i.sort_order, i.id LIMIT 1) AS imageUrl,
  COALESCE((SELECT i.alt FROM product_images i WHERE i.product_id = p.id
    ORDER BY i.sort_order, i.id LIMIT 1), '') AS imageAlt,
  p.stock > 0 AS inStock,
  (SELECT c2.slug FROM categories c2 WHERE c2.id = p.category_id) AS categorySlug`

const productSlug = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,100}$/, "Use a product slug."),
})

// GET /api/products/:slug: one active product with its photos, category and a
// few others from the same category. Drafts and archived products are 404.
catalogue.get("/products/:slug", async (c) => {
  const { slug } = parseQuery(c.req.param(), productSlug)
  const db = c.env.DB
  const product = await db
    .prepare(
      `SELECT p.id, p.slug, p.sku, p.name, p.description, p.price,
              p.sale_price AS salePrice, p.material, p.color, p.stock,
              p.category_id AS categoryId,
              c.slug AS categorySlug, c.name AS categoryName,
              parent.slug AS parentSlug, parent.name AS parentName
         FROM products p
         JOIN categories c ON c.id = p.category_id
         LEFT JOIN categories parent ON parent.id = c.parent_id
        WHERE p.slug = ? AND p.status = 'active'`
    )
    .bind(slug)
    .first<{
      id: string
      slug: string
      sku: string
      name: string
      description: string
      price: number
      salePrice: number | null
      material: string | null
      color: string | null
      stock: number
      categoryId: string
      categorySlug: string
      categoryName: string
      parentSlug: string | null
      parentName: string | null
    }>()
  if (!product) throw new HttpError(404, "That product isn't available.")

  const [images, related] = await db.batch([
    db
      .prepare(
        `SELECT url, alt FROM product_images
          WHERE product_id = ? ORDER BY sort_order, id`
      )
      .bind(product.id),
    db
      .prepare(
        `SELECT ${CARD_FIELDS}
           FROM products p
          WHERE p.status = 'active' AND p.category_id = ? AND p.id != ?
          ORDER BY p.is_bestseller DESC, p.created_at DESC, p.id
          LIMIT 4`
      )
      .bind(product.categoryId, product.id),
  ])

  type CardRow = Omit<ProductCard, "inStock"> & { inStock: number }
  c.header("Cache-Control", PUBLIC_CACHE)
  return c.json<ProductDetail>({
    id: product.id,
    slug: product.slug,
    sku: product.sku,
    name: product.name,
    description: product.description,
    price: product.price,
    salePrice: product.salePrice,
    material: product.material,
    color: product.color,
    inStock: product.stock > 0,
    lowStock: product.stock >= 1 && product.stock <= 3 ? product.stock : null,
    category: {
      slug: product.categorySlug,
      name: product.categoryName,
      parent:
        product.parentSlug && product.parentName
          ? { slug: product.parentSlug, name: product.parentName }
          : null,
    },
    images: images.results as { url: string; alt: string }[],
    related: (related.results as CardRow[]).map((row): ProductCard => ({
      ...row,
      inStock: row.inStock === 1,
    })),
  })
})
