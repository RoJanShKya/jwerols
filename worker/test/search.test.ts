import { beforeAll, describe, expect, it } from "vitest"

import type {
  ApiError,
  ProductListResponse,
  SuggestResponse,
} from "../../shared/api"
import { buildSearch, parseTerms } from "../search"
import { api, startTestEnv } from "./harness"

// Test products are made up here, in the test only: they never reach the
// real database.
type Seed = {
  slug: string
  name: string
  category: string
  price: number
  stock: number
  material?: string
  color?: string
  description?: string
  status?: "active" | "draft"
  created: string
}

const SEEDS: Seed[] = [
  {
    slug: "silver-stud",
    name: "Silver Stud Earrings",
    category: "earrings",
    price: 1200,
    stock: 3,
    material: "Silver",
    created: "2026-01-01T00:00:00Z",
  },
  {
    slug: "silver-drop",
    name: "Silver Drop",
    category: "earrings",
    price: 800,
    stock: 0,
    material: "Silver",
    created: "2026-01-02T00:00:00Z",
  },
  {
    slug: "moon",
    name: "Moonlight Pendant",
    category: "necklaces",
    price: 1500,
    stock: 4,
    material: "Silver",
    description: "A quiet pendant for every day.",
    created: "2026-01-03T00:00:00Z",
  },
  {
    slug: "sun",
    name: "Sunrise Choker",
    category: "necklaces",
    price: 900,
    stock: 4,
    color: "Gold",
    description: "Sits close, like silver light at dawn.",
    created: "2026-01-04T00:00:00Z",
  },
  {
    slug: "bali",
    name: "चाँदी की बाली",
    category: "earrings",
    price: 700,
    stock: 2,
    created: "2026-01-06T00:00:00Z",
  },
  {
    slug: "secret",
    name: "Silver Secret",
    category: "earrings",
    price: 100,
    stock: 4,
    status: "draft",
    created: "2026-01-05T00:00:00Z",
  },
]

let env: Env
const suggest = (q: string) =>
  api<SuggestResponse & ApiError>(
    env,
    `/search/suggest?q=${encodeURIComponent(q)}`
  )
const list = (query: string) =>
  api<ProductListResponse & ApiError>(env, `/products?${query}`)
const slugs = (body: ProductListResponse | SuggestResponse) =>
  body.products.map((p) => p.slug)

beforeAll(async () => {
  ;({ env } = await startTestEnv())
  for (const s of SEEDS) {
    await env.DB.prepare(
      `INSERT INTO products (id, slug, sku, name, description, category_id, price,
         material, color, stock, status, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)`
    )
      .bind(
        `id-${s.slug}`,
        s.slug,
        `SKU-${s.slug}`,
        s.name,
        s.description ?? "",
        s.category,
        s.price,
        s.material ?? null,
        s.color ?? null,
        s.stock,
        s.status ?? "active",
        s.created
      )
      .run()
  }
})

describe("parseTerms", () => {
  it("lower-cases, drops punctuation, stopwords and repeats", () => {
    expect(parseTerms("  Gold, the GOLD ring!  ")).toEqual(["gold", "ring"])
  })

  it("drops a plural s so earring finds earrings, but keeps ss words", () => {
    expect(parseTerms("earrings bracelets glass")).toEqual([
      "earring",
      "bracelet",
      "glass",
    ])
  })

  it("ignores single letters, and maps American spellings", () => {
    expect(parseTerms("a b jewelry")).toEqual(["jewellery"])
  })

  it("keeps words in Devanagari whole, vowel signs included", () => {
    expect(parseTerms("चाँदी की बाली")).toEqual(["चाँदी", "की", "बाली"])
  })

  it("leaves words that only look plural alone", () => {
    expect(parseTerms("this plus glass chains")).toEqual([
      "this",
      "plus",
      "glass",
      "chain",
    ])
  })

  it("keeps at most six words and only letters and digits", () => {
    expect(parseTerms("aa bb cc dd ee ff gg hh")).toHaveLength(6)
    expect(parseTerms(`x"; DROP TABLE products; -- 50% _off\\`)).toEqual([
      "drop",
      "table",
      "product",
      "50",
      "off",
    ])
  })

  it("cuts a very long word so the LIKE pattern stays under D1's 50 bytes", () => {
    const [word] = parseTerms("é".repeat(80))
    expect(new TextEncoder().encode(word).length).toBeLessThanOrEqual(44)
  })

  it("builds a match for nothing when there are no words", () => {
    expect(buildSearch([]).where).toBe("0 = 1")
  })
})

describe("GET /api/search/suggest", () => {
  it("lists active matches, best first, and counts them all", async () => {
    const r = await suggest("silver")
    expect(r.status).toBe(200)
    expect(r.headers.get("Cache-Control")).toContain("public")
    expect(r.body.terms).toEqual(["silver"])
    // Name starts with the word (in stock first), then the sold-out one, then
    // the material match, then the description match. The draft is never shown.
    expect(slugs(r.body)).toEqual(["silver-stud", "silver-drop", "moon", "sun"])
    expect(r.body.total).toBe(4)
  })

  it("finds a product by its Nepali name", async () => {
    for (const q of ["बाली", "चाँदी", "चाँदी बाली"]) {
      const r = await suggest(q)
      expect(slugs(r.body), q).toEqual(["bali"])
    }
  })

  it("needs every word to match", async () => {
    const r = await suggest("silver pendant")
    expect(slugs(r.body)).toEqual(["moon"])
    expect(r.body.total).toBe(1)
  })

  it("finds a plural from the singular and the other way round", async () => {
    expect(slugs((await suggest("earring")).body)).toContain("silver-stud")
    expect(slugs((await suggest("necklaces")).body).sort()).toEqual([
      "moon",
      "sun",
    ])
  })

  it("matches the category name and the colour", async () => {
    expect(slugs((await suggest("gold")).body)).toEqual(["sun"])
    const r = await suggest("necklace")
    expect(r.body.categories).toEqual([
      { slug: "necklaces", name: "Necklaces" },
    ])
  })

  it("returns the card fields the search box shows", async () => {
    const r = await suggest("stud")
    expect(r.body.products[0]).toMatchObject({
      slug: "silver-stud",
      name: "Silver Stud Earrings",
      price: 1200,
      inStock: true,
    })
  })

  it("returns nothing for a search without usable words", async () => {
    for (const q of ["", "a", "!!", "the"]) {
      const r = await suggest(q)
      expect(r.status).toBe(200)
      expect(r.body).toMatchObject({ products: [], categories: [], total: 0 })
    }
  })

  it("treats SQL and wildcards as plain text", async () => {
    for (const q of [`'; DROP TABLE products; --`, "%", "_", `"*`]) {
      const r = await suggest(q)
      expect(r.status).toBe(200)
      expect(r.body.total).toBe(0)
    }
    expect((await suggest("silver")).body.total).toBe(4)
  })

  it("refuses text longer than the limit", async () => {
    const r = await suggest("x".repeat(81))
    expect(r.status).toBe(400)
  })
})

describe("GET /api/products?q=", () => {
  it("lists the matches, best match first by default", async () => {
    const r = await list("q=silver")
    expect(r.status).toBe(200)
    expect(r.body.total).toBe(4)
    expect(slugs(r.body)).toEqual(["silver-stud", "silver-drop", "moon", "sun"])
  })

  it("still filters and sorts inside the search", async () => {
    const cheap = await list("q=silver&sort=price-asc")
    expect(slugs(cheap.body)).toEqual([
      "silver-drop",
      "sun",
      "silver-stud",
      "moon",
    ])
    const inStock = await list("q=silver&inStock=1")
    expect(slugs(inStock.body)).not.toContain("silver-drop")
    const category = await list("q=silver&category=necklaces")
    expect(slugs(category.body).sort()).toEqual(["moon", "sun"])
  })

  it("offers filter choices from the results, not the whole shop", async () => {
    const r = await list("q=sunrise")
    expect(r.body.facets).toMatchObject({
      materials: [],
      colors: ["Gold"],
      minPrice: 900,
      maxPrice: 900,
    })
  })

  it("answers 'newest' for sort=relevance without words, and without sort", async () => {
    const plain = await list("")
    const relevance = await list("sort=relevance")
    expect(slugs(relevance.body)).toEqual(slugs(plain.body))
    expect(slugs(plain.body)[0]).toBe("bali")
  })

  it("stays under D1's 100 bound values with six words and every filter", async () => {
    const r = await list(
      "q=silver+stud+earring+drop+moon+pendant&category=earrings&minPrice=1&maxPrice=9999&material=Silver&color=Silver&inStock=1&page=2&pageSize=5"
    )
    expect(r.status).toBe(200)
    expect(r.body.total).toBe(0)
  })

  it("pages through search results", async () => {
    const first = await list("q=silver&pageSize=2&page=1")
    const second = await list("q=silver&pageSize=2&page=2")
    expect(first.body.total).toBe(4)
    expect(slugs(first.body)).toEqual(["silver-stud", "silver-drop"])
    expect(slugs(second.body)).toEqual(["moon", "sun"])
  })

  it("finds nothing, without an error, for unusable words", async () => {
    const r = await list("q=a")
    expect(r.status).toBe(200)
    expect(r.body.total).toBe(0)
  })
})
