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
  type SuggestResponse,
} from "../../shared/api"
import { HttpError, parseQuery, type AppEnv } from "../http"
import { SEARCH_JOINS, buildSearch, parseTerms } from "../search"

// Public catalogue reads: categories and the product list. No sign-in needed,
// and only products with status "active" are ever shown. Everything the
// client sends is validated here; prices and stock come from the database.

export const catalogue = new Hono<AppEnv>()

// Public data, the same for everyone: a short cache keeps repeat visits and
// the database cheap. Prices and stock are checked again server-side at
// checkout, so a 30 second delay never decides what someone pays.
// A category the shop may show: not hidden, and not under a hidden one.
const SHOWN = (alias: string) =>
  `${alias}.hidden_at IS NULL AND (${alias}.parent_id IS NULL OR NOT EXISTS
     (SELECT 1 FROM categories h WHERE h.id = ${alias}.parent_id AND h.hidden_at IS NOT NULL))`

const PUBLIC_CACHE = "public, max-age=30, stale-while-revalidate=120"

// GET /api/categories
catalogue.get("/categories", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT c.id, c.slug, c.name, c.parent_id AS parentId,
            (SELECT COUNT(*) FROM products p
              WHERE p.status = 'active'
                AND (p.category_id = c.id
                     OR p.category_id IN (SELECT id FROM categories k
                                          WHERE k.parent_id = c.id AND k.hidden_at IS NULL))
            ) AS productCount
       FROM categories c
      WHERE ${SHOWN("c")}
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

const searchText = z.string().trim().max(LIMITS.searchText)

const listQuery = z.object({
  q: searchText.optional(),
  category: z
    .string()
    .regex(/^[a-z0-9-]{1,60}$/, "Use a category slug.")
    .optional(),
  // No sort given: best match first for a search, newest first otherwise.
  sort: z.enum(PRODUCT_SORTS as [ProductSort, ...ProductSort[]]).optional(),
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

// Shared by the list and the "related" row on a product page.
export const CARD_FIELDS = `p.id, p.slug, p.name, p.price, p.sale_price AS salePrice,
  (SELECT i.url FROM product_images i WHERE i.product_id = p.id
    ORDER BY i.sort_order, i.id LIMIT 1) AS imageUrl,
  COALESCE((SELECT i.alt FROM product_images i WHERE i.product_id = p.id
    ORDER BY i.sort_order, i.id LIMIT 1), '') AS imageAlt,
  p.stock > 0 AS inStock,
  (SELECT c2.slug FROM categories c2 WHERE c2.id = p.category_id) AS categorySlug`
// The price a shopper pays.
const EFFECTIVE_PRICE = "COALESCE(p.sale_price, p.price)"

const ORDER: Record<Exclude<ProductSort, "relevance">, string> = {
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
      `SELECT id FROM categories c WHERE slug = ? AND ${SHOWN("c")}`
    )
      .bind(q.category)
      .first<{ id: string }>()
    if (!category) throw new HttpError(404, "That category doesn't exist.")
    scope.push(
      "(p.category_id = ? OR p.category_id IN (SELECT id FROM categories WHERE parent_id = ? AND hidden_at IS NULL))"
    )
    scopeParams.push(category.id, category.id)
  }

  // A search narrows the scope too, so the filter choices (materials, colours,
  // price range) describe the results rather than the whole shop.
  const search = q.q ? buildSearch(parseTerms(q.q)) : null
  if (search) {
    scope.push(`(${search.where})`)
    scopeParams.push(...search.whereParams)
  }
  const from = search ? `products p ${SEARCH_JOINS}` : "products p"
  const sort = q.sort && q.sort !== "relevance" ? q.sort : null
  const order =
    sort === null && search
      ? {
          sql: `${search.score} DESC, (p.stock > 0) DESC, p.is_bestseller DESC, p.created_at DESC, p.id`,
          params: search.scoreParams,
        }
      : { sql: ORDER[sort ?? "newest"], params: [] }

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
        `SELECT ${CARD_FIELDS}
           FROM ${from}
          WHERE ${whereSql}
          ORDER BY ${order.sql}
          LIMIT ? OFFSET ?`
      )
      .bind(...params, ...order.params, q.pageSize, offset),
    db
      .prepare(`SELECT COUNT(*) AS total FROM ${from} WHERE ${whereSql}`)
      .bind(...params),
    db
      .prepare(
        `SELECT MIN(p.material) AS value FROM ${from}
          WHERE ${scopeSql} AND p.material IS NOT NULL
          GROUP BY p.material COLLATE NOCASE
          ORDER BY p.material COLLATE NOCASE`
      )
      .bind(...scopeParams),
    db
      .prepare(
        `SELECT MIN(p.color) AS value FROM ${from}
          WHERE ${scopeSql} AND p.color IS NOT NULL
          GROUP BY p.color COLLATE NOCASE
          ORDER BY p.color COLLATE NOCASE`
      )
      .bind(...scopeParams),
    db
      .prepare(
        `SELECT MIN(${EFFECTIVE_PRICE}) AS minPrice, MAX(${EFFECTIVE_PRICE}) AS maxPrice
           FROM ${from} WHERE ${scopeSql}`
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
              p.sale_price AS salePrice, p.material, p.color, p.size, p.stock,
              p.category_id AS categoryId,
              c.slug AS categorySlug, c.name AS categoryName,
              parent.slug AS parentSlug, parent.name AS parentName,
              (c.hidden_at IS NOT NULL OR parent.hidden_at IS NOT NULL) AS categoryHidden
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
      size: string | null
      stock: number
      categoryId: string
      categorySlug: string
      categoryName: string
      parentSlug: string | null
      parentName: string | null
      categoryHidden: number
    }>()
  if (!product) throw new HttpError(404, "That product isn't available.")

  const [images, related] = await db.batch([
    db
      .prepare(
        `SELECT id, url, alt FROM product_images
          WHERE product_id = ? ORDER BY sort_order, id`
      )
      .bind(product.id),
    db
      .prepare(
        `SELECT ${CARD_FIELDS}
           FROM products p
          WHERE p.status = 'active' AND p.category_id = ? AND p.id != ?
            AND ? = 0
          ORDER BY p.is_bestseller DESC, p.created_at DESC, p.id
          LIMIT 4`
      )
      .bind(product.categoryId, product.id, product.categoryHidden),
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
    size: product.size,
    color: product.color,
    inStock: product.stock > 0,
    lowStock: product.stock >= 1 && product.stock <= 3 ? product.stock : null,
    category: {
      slug: product.categorySlug,
      name: product.categoryName,
      hidden: product.categoryHidden === 1,
      parent:
        product.parentSlug && product.parentName
          ? { slug: product.parentSlug, name: product.parentName }
          : null,
    },
    images: images.results as ProductDetail["images"],
    related: (related.results as CardRow[]).map((row): ProductCard => ({
      ...row,
      inStock: row.inStock === 1,
    })),
  })
})

const suggestQuery = z.object({ q: searchText })

// GET /api/search/suggest?q=: the few best matches while someone types, plus
// any category whose name matches. One short batch, small answer.
catalogue.get("/search/suggest", async (c) => {
  const { q } = parseQuery(c.req.query(), suggestQuery)
  const terms = parseTerms(q)
  const empty: SuggestResponse = {
    terms,
    products: [],
    categories: [],
    total: 0,
  }
  // Cached only once there is an answer: an error must not be kept for 30 s.
  if (terms.length === 0) {
    c.header("Cache-Control", PUBLIC_CACHE)
    return c.json<SuggestResponse>(empty)
  }

  const search = buildSearch(terms)
  const db = c.env.DB
  const named = terms.map(() => "name LIKE ?").join(" OR ")
  const [list, count, categories] = await db.batch([
    db
      .prepare(
        `SELECT ${CARD_FIELDS}
           FROM products p ${SEARCH_JOINS}
          WHERE p.status = 'active' AND ${search.where}
          ORDER BY ${search.score} DESC, (p.stock > 0) DESC,
                   p.is_bestseller DESC, p.created_at DESC, p.id
          LIMIT ?`
      )
      .bind(...search.whereParams, ...search.scoreParams, LIMITS.suggestions),
    db
      .prepare(
        `SELECT COUNT(*) AS total FROM products p ${SEARCH_JOINS}
          WHERE p.status = 'active' AND ${search.where}`
      )
      .bind(...search.whereParams),
    // Only sections that have something to show.
    db
      .prepare(
        `SELECT slug, name FROM categories
          WHERE (${named}) AND ${SHOWN("categories")}
            AND EXISTS (SELECT 1 FROM products p
                         WHERE p.status = 'active'
                           AND (p.category_id = categories.id
                                OR p.category_id IN
                                   (SELECT id FROM categories k WHERE k.parent_id = categories.id)))
          ORDER BY sort_order, name
          LIMIT 3`
      )
      .bind(...terms.map((term) => `%${term}%`)),
  ])

  type Row = Omit<ProductCard, "inStock"> & { inStock: number }
  c.header("Cache-Control", PUBLIC_CACHE)
  return c.json<SuggestResponse>({
    terms,
    products: (list.results as Row[]).map((row): ProductCard => ({
      ...row,
      inStock: row.inStock === 1,
    })),
    categories: categories.results as { slug: string; name: string }[],
    total: (count.results[0] as { total: number }).total,
  })
})
