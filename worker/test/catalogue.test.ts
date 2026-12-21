import { beforeAll, describe, expect, it } from "vitest"

import type {
  ApiError,
  CategoriesResponse,
  ProductListResponse,
} from "../../shared/api"
import { api, startTestEnv } from "./harness"

// Test products are made up here, in the test only: they never reach the
// real database.
type Seed = {
  slug: string
  name: string
  category: string
  price: number
  sale?: number
  material?: string
  color?: string
  stock?: number
  status?: "active" | "draft" | "archived"
  bestseller?: boolean
  created: string
  image?: string
}

const SEEDS: Seed[] = [
  {
    slug: "a",
    name: "A",
    category: "earrings",
    price: 500,
    material: "Silver",
    color: "Silver",
    stock: 5,
    created: "2026-01-01T00:00:00Z",
    image: "/a.jpg",
  },
  {
    slug: "b",
    name: "B",
    category: "earrings",
    price: 1000,
    sale: 800,
    material: "Gold plated",
    color: "Gold",
    stock: 0,
    bestseller: true,
    created: "2026-01-02T00:00:00Z",
  },
  {
    slug: "c",
    name: "C",
    category: "necklaces",
    price: 2000,
    material: "Silver",
    color: "Silver",
    stock: 3,
    created: "2026-01-03T00:00:00Z",
  },
  {
    slug: "d",
    name: "D",
    category: "handbags",
    price: 3000,
    stock: 2,
    created: "2026-01-04T00:00:00Z",
  },
  {
    slug: "hidden-draft",
    name: "Draft",
    category: "earrings",
    price: 100,
    stock: 9,
    status: "draft",
    created: "2026-01-05T00:00:00Z",
  },
  {
    slug: "hidden-archived",
    name: "Archived",
    category: "earrings",
    price: 100,
    stock: 9,
    status: "archived",
    created: "2026-01-06T00:00:00Z",
  },
]

let env: Env
const list = (query = "") => api<ProductListResponse>(env, `/products${query}`)
const slugs = (r: { body: ProductListResponse }) =>
  r.body.products.map((p) => p.slug)

beforeAll(async () => {
  ;({ env } = await startTestEnv())
  for (const s of SEEDS) {
    await env.DB.prepare(
      `INSERT INTO products (id, slug, sku, name, category_id, price, sale_price,
         material, color, stock, is_bestseller, status, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13)`
    )
      .bind(
        `id-${s.slug}`,
        s.slug,
        `SKU-${s.slug}`,
        s.name,
        s.category,
        s.price,
        s.sale ?? null,
        s.material ?? null,
        s.color ?? null,
        s.stock ?? 0,
        s.bestseller ? 1 : 0,
        s.status ?? "active",
        s.created
      )
      .run()
    if (s.image) {
      await env.DB.prepare(
        "INSERT INTO product_images (id, product_id, url, alt, sort_order) VALUES (?1, ?2, ?3, 'alt text', 0)"
      )
        .bind(`img-${s.slug}`, `id-${s.slug}`, s.image)
        .run()
    }
  }
})

describe("GET /api/categories", () => {
  it("lists the shop's categories with counts that include children", async () => {
    const r = await api<CategoriesResponse>(env, "/categories")
    expect(r.status).toBe(200)
    expect(r.headers.get("Cache-Control")).toContain("public")
    const bySlug = Object.fromEntries(r.body.categories.map((c) => [c.slug, c]))
    expect(bySlug.earrings.productCount).toBe(2) // drafts and archived don't count
    expect(bySlug.jewellery.productCount).toBe(3) // earrings + necklaces
    expect(bySlug.accessories.productCount).toBe(1)
    expect(bySlug.rings.productCount).toBe(0)
    expect(bySlug.earrings.parentId).toBe("jewellery")
  })
})

describe("GET /api/products", () => {
  it("shows only active products, newest first, briefly cacheable", async () => {
    const r = await list()
    expect(r.status).toBe(200)
    expect(r.headers.get("Cache-Control")).toBe(
      "public, max-age=30, stale-while-revalidate=120"
    )
    expect(slugs(r)).toEqual(["d", "c", "b", "a"])
    expect(r.body.total).toBe(4)
  })

  it("returns card fields: sale price, stock and the first image", async () => {
    const r = await list("?category=earrings&sort=price-asc")
    const [a, b] = r.body.products
    expect(a).toMatchObject({
      slug: "a",
      price: 500,
      salePrice: null,
      imageUrl: "/a.jpg",
      imageAlt: "alt text",
      inStock: true,
      categorySlug: "earrings",
    })
    expect(b).toMatchObject({
      slug: "b",
      salePrice: 800,
      imageUrl: null,
      inStock: false,
    })
  })

  it("filters by a category and everything under it", async () => {
    expect(slugs(await list("?category=jewellery"))).toEqual(["c", "b", "a"])
    expect(slugs(await list("?category=necklaces"))).toEqual(["c"])
    expect(slugs(await list("?category=rings"))).toEqual([])
  })

  it("404s for an unknown category", async () => {
    const r = await api<ApiError>(env, "/products?category=nope")
    expect(r.status).toBe(404)
    expect(r.body.error).toBe("That category doesn't exist.")
  })

  it("filters by price using the sale price", async () => {
    expect(slugs(await list("?minPrice=600&maxPrice=900"))).toEqual(["b"])
    expect(slugs(await list("?maxPrice=500"))).toEqual(["a"])
  })

  it("shows the shop's bestsellers and featured products as collections", async () => {
    expect(slugs(await list("?collection=bestseller"))).toEqual(["b"])
    expect(slugs(await list("?collection=featured"))).toEqual([])
    expect((await api<ApiError>(env, "/products?collection=sale")).status).toBe(
      400
    )
  })

  it("lists a material once even if it was typed in different cases", async () => {
    await env.DB.prepare(
      `INSERT INTO products (id, slug, sku, name, category_id, price, material, status)
       VALUES ('id-dup', 'dup', 'SKU-dup', 'Dup', 'rings', 100, 'silver', 'active')`
    ).run()
    const r = await list("?category=jewellery")
    await env.DB.prepare("DELETE FROM products WHERE id = 'id-dup'").run()
    expect(
      r.body.facets.materials.filter((m) => m.toLowerCase() === "silver")
    ).toHaveLength(1)
  })

  it("filters by material, colour and availability", async () => {
    expect(slugs(await list("?material=silver"))).toEqual(["c", "a"])
    expect(slugs(await list("?color=Gold"))).toEqual(["b"])
    expect(slugs(await list("?inStock=1&category=earrings"))).toEqual(["a"])
  })

  it("sorts by price, popularity and discount", async () => {
    expect(slugs(await list("?sort=price-asc"))).toEqual(["a", "b", "c", "d"])
    expect(slugs(await list("?sort=price-desc"))).toEqual(["d", "c", "b", "a"])
    expect((await list("?sort=popular")).body.products[0].slug).toBe("b")
    expect((await list("?sort=discount")).body.products[0].slug).toBe("b")
  })

  it("pages the results", async () => {
    const first = await list("?pageSize=3&page=1")
    expect(slugs(first)).toEqual(["d", "c", "b"])
    expect(first.body).toMatchObject({ total: 4, page: 1, pageSize: 3 })
    expect(slugs(await list("?pageSize=3&page=2"))).toEqual(["a"])
    expect(slugs(await list("?pageSize=3&page=9"))).toEqual([])
  })

  it("offers facets from the whole category, not the current filters", async () => {
    const r = await list("?category=earrings&material=silver")
    expect(r.body.facets).toEqual({
      materials: ["Gold plated", "Silver"],
      colors: ["Gold", "Silver"],
      minPrice: 500,
      maxPrice: 800,
    })
  })

  it("rejects bad input with a message naming the parameter", async () => {
    for (const query of [
      "?sort=cheapest",
      "?page=0",
      "?page=abc",
      "?pageSize=999",
      "?minPrice=-5",
      "?minPrice=900&maxPrice=100",
      "?category=Bad%20Slug",
      "?inStock=0",
    ]) {
      const r = await api<ApiError>(env, `/products${query}`)
      expect(r.status, query).toBe(400)
      expect(r.body.error, query).toMatch(/^Check "/)
      // Errors are never cached.
      expect(r.headers.get("Cache-Control"), query).toBe("private, no-store")
    }
  })

  it("treats SQL in a filter as plain text", async () => {
    const r = await list("?material=" + encodeURIComponent("x' OR '1'='1"))
    expect(r.status).toBe(200)
    expect(r.body.products).toEqual([])
  })
})
