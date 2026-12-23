import { beforeAll, describe, expect, it } from "vitest"

import type {
  AdminCategoriesResponse,
  AuthResponse,
  CategoriesResponse,
  ProductDetail,
  ProductListResponse,
} from "../../shared/api"
import { api, cookieFrom, send, startTestEnv } from "./harness"

// The category tree editor's API (AD2-5) and what hiding does to the shop.

let env: Env
let admin: string
let shopper: string
beforeAll(async () => {
  ;({ env } = await startTestEnv())
  const make = async (email: string) => {
    const res = await send<AuthResponse>(
      env,
      "POST",
      "/auth/signup",
      { name: "Test Person", email, password: "correct horse battery" },
      { headers: { "CF-Connecting-IP": `198.51.100.${email.length}` } }
    )
    return cookieFrom(res)
  }
  admin = await make("cat-admin@example.com")
  await env.DB.prepare(
    "UPDATE users SET role = 'admin' WHERE email = 'cat-admin@example.com'"
  ).run()
  shopper = await make("cat-shopper@x.com")
})

type Failure = { error: string }
type List = AdminCategoriesResponse & Failure
const get = (cookie = admin) => api<List>(env, "/admin/categories", { cookie })
const post = (body: unknown, cookie = admin) =>
  send<List>(env, "POST", "/admin/categories", body, { cookie })
const patch = (id: string, body: unknown, cookie = admin) =>
  send<List>(env, "PATCH", `/admin/categories/${id}`, body, { cookie })
const put = (body: unknown) =>
  send<List>(env, "PUT", "/admin/categories/order", body, { cookie: admin })
const del = (id: string) =>
  send<List>(env, "DELETE", `/admin/categories/${id}`, undefined, {
    cookie: admin,
  })
const ids = (r: { body: List }, parent: string | null = null) =>
  r.body.categories.filter((c) => c.parentId === parent).map((c) => c.id)
const audit = (action: string) =>
  env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = ?")
    .bind(action)
    .first<{ n: number }>()
    .then((r) => r?.n ?? 0)

describe("access", () => {
  it("is refused to signed-out people and customers, on every method", async () => {
    expect((await api<Failure>(env, "/admin/categories")).status).toBe(401)
    expect((await get(shopper)).status).toBe(403)
    expect((await post({ name: "Hats", parentId: null }, shopper)).status).toBe(
      403
    )
    expect((await patch("rings", { hidden: true }, shopper)).status).toBe(403)
    const stillShown = await api<CategoriesResponse>(env, "/categories")
    expect(stillShown.body.categories.some((c) => c.slug === "rings")).toBe(
      true
    )
  })
})

describe("reading", () => {
  it("lists the seeded tree in menu order with counts", async () => {
    const r = await get()
    expect(r.status).toBe(200)
    expect(ids(r).slice(0, 2)).toEqual(["jewellery", "accessories"])
    expect(ids(r, "jewellery").slice(0, 3)).toEqual([
      "earrings",
      "necklaces",
      "rings",
    ])
    const order = r.body.categories.map((c) => c.id)
    expect(order.indexOf("earrings")).toBe(order.indexOf("jewellery") + 1)
    expect(
      r.body.categories.find((c) => c.id === "jewellery")?.childCount
    ).toBe(8)
  })
})

describe("adding", () => {
  it("adds a category last among its siblings, with a slug made from the name", async () => {
    const r = await post({ name: "Brooches & Pins", parentId: "jewellery" })
    expect(r.status).toBe(201)
    const added = r.body.categories.find((c) => c.name === "Brooches & Pins")
    expect(added).toMatchObject({
      id: "brooches-pins",
      slug: "brooches-pins",
      parentId: "jewellery",
      hidden: false,
    })
    expect(ids(r, "jewellery").at(-1)).toBe("brooches-pins")
    expect(await audit("category.create")).toBe(1)
  })

  it("lets the slug be chosen, and refuses a taken or bad one", async () => {
    expect(
      (await post({ name: "Tiaras", slug: "tiaras", parentId: null })).status
    ).toBe(201)
    const taken = await post({ name: "Other", slug: "tiaras", parentId: null })
    expect(taken.status).toBe(409)
    expect(taken.body.error).toMatch(/already used/)
    expect(
      (await post({ name: "X", slug: "Bad Slug!", parentId: null })).status
    ).toBe(400)
    expect((await post({ name: "!!!", parentId: null })).status).toBe(400)
  })

  it("refuses a duplicate name under the same parent but not elsewhere", async () => {
    expect((await post({ name: "RINGS", parentId: "jewellery" })).status).toBe(
      409
    )
    expect(
      (
        await post({
          name: "Rings",
          parentId: "accessories",
          slug: "rings-acc",
        })
      ).status
    ).toBe(201)
  })

  it("refuses a third level and a parent that doesn't exist", async () => {
    expect((await post({ name: "Deep", parentId: "rings" })).status).toBe(400)
    expect((await post({ name: "Lost", parentId: "nope" })).status).toBe(404)
  })

  it("refuses an empty or oversized name", async () => {
    expect((await post({ name: "  ", parentId: null })).status).toBe(400)
    expect((await post({ name: "x".repeat(61), parentId: null })).status).toBe(
      400
    )
  })
})

describe("renaming, moving and hiding", () => {
  it("renames without touching the slug", async () => {
    const r = await patch("necklaces", { name: "Necklaces & chains" })
    expect(r.status).toBe(200)
    expect(r.body.categories.find((c) => c.id === "necklaces")).toMatchObject({
      name: "Necklaces & chains",
      slug: "necklaces",
    })
    expect(await audit("category.update")).toBeGreaterThan(0)
  })

  it("moves a category to another main category, last in its new group", async () => {
    const r = await patch("pendants", { parentId: "accessories" })
    expect(r.status).toBe(200)
    expect(ids(r, "accessories").at(-1)).toBe("pendants")
    expect(ids(r, "jewellery")).not.toContain("pendants")
    await patch("pendants", { parentId: "jewellery" })
  })

  it("refuses a move that would break the two levels", async () => {
    // Under a subcategory.
    expect((await patch("pendants", { parentId: "rings" })).status).toBe(400)
    // Under itself.
    expect((await patch("jewellery", { parentId: "jewellery" })).status).toBe(
      400
    )
    // A main category with subcategories can't go under another.
    const r = await patch("jewellery", { parentId: "accessories" })
    expect(r.status).toBe(409)
    expect(r.body.error).toMatch(/subcategories/)
    expect(ids(await get())).toContain("jewellery")
  })

  it("hides and shows, and writes nothing when the category doesn't exist", async () => {
    expect((await patch("nope", { hidden: true })).status).toBe(404)
    expect((await patch("rings", {})).status).toBe(400)
    const hidden = await patch("rings", { hidden: true })
    expect(hidden.body.categories.find((c) => c.id === "rings")?.hidden).toBe(
      true
    )
    const shown = await patch("rings", { hidden: false })
    expect(shown.body.categories.find((c) => c.id === "rings")?.hidden).toBe(
      false
    )
  })
})

describe("what hiding does to the shop", () => {
  it("removes the category, and everything under it, from the public tree and its page", async () => {
    await patch("jewellery", { hidden: true })
    const tree = await api<CategoriesResponse>(env, "/categories")
    const slugs = tree.body.categories.map((c) => c.slug)
    expect(slugs).not.toContain("jewellery")
    expect(slugs).not.toContain("earrings")
    expect(slugs).toContain("accessories")
    expect(
      (await api<Failure>(env, "/products?category=earrings")).status
    ).toBe(404)
    expect(
      (await api<Failure>(env, "/products?category=jewellery")).status
    ).toBe(404)
    // The admin still sees it.
    expect(
      (await get()).body.categories.find((c) => c.id === "jewellery")?.hidden
    ).toBe(true)
    await patch("jewellery", { hidden: false })
    expect(
      (await api<CategoriesResponse>(env, "/categories")).body.categories.map(
        (c) => c.slug
      )
    ).toContain("earrings")
  })
})

describe("reordering", () => {
  it("saves a new order for one group", async () => {
    const before = ids(await get(), "jewellery")
    const next = [...before].reverse()
    const r = await put({ parentId: "jewellery", ids: next })
    expect(r.status).toBe(200)
    expect(ids(r, "jewellery")).toEqual(next)
    // The shop's menu follows.
    const tree = await api<CategoriesResponse>(env, "/categories")
    expect(
      tree.body.categories
        .filter((c) => c.parentId === "jewellery")
        .map((c) => c.id)
    ).toEqual(next)
    expect(await audit("category.reorder")).toBe(1)
  })

  it("refuses a list that isn't exactly the group", async () => {
    const now = ids(await get(), "jewellery")
    expect(
      (await put({ parentId: "jewellery", ids: now.slice(1) })).status
    ).toBe(409)
    expect(
      (await put({ parentId: "jewellery", ids: [...now, "tiaras"] })).status
    ).toBe(409)
    expect(
      (
        await put({
          parentId: "jewellery",
          ids: [now[0], now[0], ...now.slice(2)],
        })
      ).status
    ).toBe(409)
  })

  it("writes no record when the order didn't change", async () => {
    const now = ids(await get(), "accessories")
    const before = await audit("category.reorder")
    expect((await put({ parentId: "accessories", ids: now })).status).toBe(200)
    expect(await audit("category.reorder")).toBe(before)
  })
})

describe("removing", () => {
  it("removes an empty category and records it", async () => {
    const r = await del("tiaras")
    expect(r.status).toBe(200)
    expect(ids(r)).not.toContain("tiaras")
    expect(await audit("category.delete")).toBe(1)
  })

  it("refuses one with products or subcategories, and writes nothing", async () => {
    await env.DB.prepare(
      "INSERT INTO products (id, slug, sku, name, category_id, price) VALUES ('cp', 'cp', 'CP', 'CP', 'wallets', 100)"
    ).run()
    expect((await del("wallets")).status).toBe(409)
    expect((await del("jewellery")).status).toBe(409)
    expect(await audit("category.delete")).toBe(1)
    expect(
      (await get()).body.categories.find((c) => c.id === "wallets")
        ?.productCount
    ).toBe(1)
    expect((await del("nope")).status).toBe(404)
  })
})

describe("hidden children do not leak", () => {
  const add = (slug: string, category: string, name: string) =>
    env.DB.prepare(
      `INSERT OR IGNORE INTO products (id, slug, sku, name, category_id, price,
         stock, status, created_at, updated_at)
       VALUES (?1, ?1, ?1, ?2, ?3, 1000, 5, 'active', '2026-01-01T00:00:00Z',
         '2026-01-01T00:00:00Z')`
    )
      .bind(slug, name, category)
      .run()

  it("keeps a hidden child's products out of its parent's list, count, search and detail page", async () => {
    await add("leak-visible", "earrings", "Visible Zirconia Stud")
    await add("leak-hidden", "rings", "Secret Zirconia Band")
    await patch("rings", { hidden: true })
    try {
      const list = await api<ProductListResponse>(
        env,
        "/products?category=jewellery"
      )
      const slugs = list.body.products.map((p) => p.slug)
      expect(slugs).toContain("leak-visible")
      expect(slugs).not.toContain("leak-hidden")

      const tree = await api<CategoriesResponse>(env, "/categories")
      const jewellery = tree.body.categories.find((c) => c.slug === "jewellery")
      expect(jewellery?.productCount).toBe(list.body.total)

      // A hidden category's name is not searchable by shoppers...
      const found = await api<ProductListResponse>(env, "/products?q=rings")
      expect(found.body.products.map((p) => p.slug)).not.toContain(
        "leak-hidden"
      )
      // ...but the admin can still find the product through it.
      const adminFound = await api<{ products: { slug: string }[] }>(
        env,
        "/admin/products?q=rings",
        { cookie: admin }
      )
      expect(adminFound.body.products.map((p) => p.slug)).toContain(
        "leak-hidden"
      )

      const detail = await api<ProductDetail>(env, "/products/leak-hidden")
      expect(detail.body.category.hidden).toBe(true)
      expect(detail.body.related).toEqual([])
      const open = await api<ProductDetail>(env, "/products/leak-visible")
      expect(open.body.category.hidden).toBe(false)
    } finally {
      await patch("rings", { hidden: false })
    }
  })
})

describe("category writes stay honest", () => {
  const auditCount = async () =>
    (
      await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM audit_log WHERE entity_id = 'bangles'"
      ).first<{ n: number }>()
    )?.n ?? 0

  it("writes no audit row when nothing changes", async () => {
    const before = await auditCount()
    expect((await patch("bangles", { hidden: false })).status).toBe(200)
    expect(await auditCount()).toBe(before)
  })

  it("refuses a create that lost a race on the same address", async () => {
    const [a, b] = await Promise.all([
      post({ name: "Race one", slug: "race-x", parentId: null }),
      post({ name: "Race two", slug: "race-x", parentId: null }),
    ])
    expect([a.status, b.status].sort()).toEqual([201, 409])
  })
})
