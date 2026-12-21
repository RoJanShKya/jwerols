import { beforeAll, describe, expect, it } from "vitest"

import type { ApiError, ProductDetail } from "../../shared/api"
import { api, startTestEnv } from "./harness"

// Test products are made up here, in the test only: they never reach the
// real database.
type Seed = {
  slug: string
  category: string
  price: number
  sale?: number
  stock: number
  status?: "active" | "draft" | "archived"
  bestseller?: boolean
  material?: string
  description?: string
  created: string
}

const SEEDS: Seed[] = [
  {
    slug: "stud",
    category: "earrings",
    price: 1200,
    sale: 900,
    stock: 2,
    material: "Silver",
    description: "First paragraph.\n\nSecond paragraph.",
    created: "2026-01-01T00:00:00Z",
  },
  {
    slug: "hoop",
    category: "earrings",
    price: 600,
    stock: 5,
    bestseller: true,
    created: "2026-01-02T00:00:00Z",
  },
  {
    slug: "drop",
    category: "earrings",
    price: 800,
    stock: 0,
    created: "2026-01-03T00:00:00Z",
  },
  {
    slug: "choker",
    category: "necklaces",
    price: 1500,
    stock: 10,
    created: "2026-01-04T00:00:00Z",
  },
  {
    slug: "draft-one",
    category: "earrings",
    price: 100,
    stock: 4,
    status: "draft",
    created: "2026-01-05T00:00:00Z",
  },
  {
    slug: "old-one",
    category: "earrings",
    price: 100,
    stock: 4,
    status: "archived",
    created: "2026-01-06T00:00:00Z",
  },
]

let env: Env
const one = (slug: string) =>
  api<ProductDetail & ApiError>(env, `/products/${slug}`)

beforeAll(async () => {
  ;({ env } = await startTestEnv())
  for (const s of SEEDS) {
    await env.DB.prepare(
      `INSERT INTO products (id, slug, sku, name, description, category_id, price,
         sale_price, material, stock, is_bestseller, status, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13)`
    )
      .bind(
        `id-${s.slug}`,
        s.slug,
        `SKU-${s.slug}`,
        `Name ${s.slug}`,
        s.description ?? "",
        s.category,
        s.price,
        s.sale ?? null,
        s.material ?? null,
        s.stock,
        s.bestseller ? 1 : 0,
        s.status ?? "active",
        s.created
      )
      .run()
  }
  // Two photos, inserted out of order.
  for (const [id, url, order] of [
    ["img-2", "/stud-2.jpg", 2],
    ["img-1", "/stud-1.jpg", 1],
  ] as const) {
    await env.DB.prepare(
      "INSERT INTO product_images (id, product_id, url, alt, sort_order) VALUES (?1, 'id-stud', ?2, ?3, ?4)"
    )
      .bind(id, url, `photo ${order}`, order)
      .run()
  }
})

describe("GET /api/products/:slug", () => {
  it("returns the product with its price, details, category and photos in order", async () => {
    const r = await one("stud")
    expect(r.status).toBe(200)
    expect(r.headers.get("Cache-Control")).toContain("public")
    expect(r.body).toMatchObject({
      slug: "stud",
      sku: "SKU-stud",
      price: 1200,
      salePrice: 900,
      material: "Silver",
      color: null,
      inStock: true,
      description: "First paragraph.\n\nSecond paragraph.",
      category: {
        slug: "earrings",
        name: "Earrings",
        parent: { slug: "jewellery", name: "Jewellery" },
      },
    })
    expect(r.body.images.map((i) => i.url)).toEqual([
      "/stud-1.jpg",
      "/stud-2.jpg",
    ])
    // Each photo has its own id; the page uses it as the list key.
    expect(r.body.images.map((i) => i.id)).toEqual(["img-1", "img-2"])
  })

  it("says how many are left only when one to three are", async () => {
    expect((await one("stud")).body.lowStock).toBe(2)
    expect((await one("hoop")).body.lowStock).toBeNull() // 5 in stock
    const out = await one("drop")
    expect(out.body.inStock).toBe(false)
    expect(out.body.lowStock).toBeNull() // sold out is not "low"
  })

  it("lists other active products from the same category, never itself or hidden ones", async () => {
    const r = await one("stud")
    const slugs = r.body.related.map((p) => p.slug)
    expect(slugs).toEqual(["hoop", "drop"]) // bestseller first; no necklace, draft or archived
    expect(slugs).not.toContain("stud")
    expect(r.body.related[1]).toMatchObject({ inStock: false })
  })

  it("has no related products when it is the only one in its category", async () => {
    const r = await one("choker")
    expect(r.body.related).toEqual([])
    expect(r.body.category.parent?.slug).toBe("jewellery")
  })

  it.each(["draft-one", "old-one", "does-not-exist"])(
    "answers 404 for %s",
    async (slug) => {
      const r = await one(slug)
      expect(r.status).toBe(404)
      expect(r.body.error).toBe("That product isn't available.")
      expect(r.headers.get("Cache-Control")).toBe("private, no-store")
    }
  )

  it("rejects a slug that can't be one", async () => {
    const r = await one("Bad_Slug!")
    expect(r.status).toBe(400)
  })
})
