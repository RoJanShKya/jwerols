import { beforeAll, describe, expect, it } from "vitest"

import type {
  AdminProductListResponse,
  AuthResponse,
  BulkStatusResponse,
  CatalogueHealthResponse,
} from "../../shared/api"
import { api, cookieFrom, send, startTestEnv } from "./harness"

// The admin product list and the bulk status change (AD2-1).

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
  admin = await make("products-admin@example.com")
  await env.DB.prepare(
    "UPDATE users SET role = 'admin' WHERE email = 'products-admin@example.com'"
  ).run()
  shopper = await make("products-shopper@x.com")

  const rows: [
    string,
    string,
    string,
    string,
    number,
    number | null,
    number,
    string,
    string,
  ][] = [
    // id, sku, name, category, price, sale, stock, status, description
    [
      "p1",
      "JW-RING-001",
      "Gold ring",
      "rings",
      5000,
      null,
      10,
      "active",
      "A plain gold ring",
    ],
    [
      "p2",
      "JW-RING-002",
      "Silver ring",
      "rings",
      3000,
      2500,
      2,
      "active",
      "Sterling silver",
    ],
    [
      "p3",
      "JW-EAR-001",
      "Pearl earrings",
      "earrings",
      4000,
      null,
      0,
      "draft",
      "",
    ],
    [
      "p4",
      "AC-BAG-001",
      "Leather handbag",
      "handbags",
      9000,
      null,
      5,
      "archived",
      "Real leather",
    ],
  ]
  for (const [id, sku, name, cat, price, sale, stock, status, desc] of rows) {
    await env.DB.prepare(
      `INSERT INTO products (id, slug, sku, name, category_id, price, sale_price, stock, status, description)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(id, `slug-${id}`, sku, name, cat, price, sale, stock, status, desc)
      .run()
  }
  await env.DB.prepare(
    "INSERT INTO product_images (id, product_id, url, alt) VALUES ('i1', 'p1', '/img/a.jpg', 'Gold ring')"
  ).run()
})

type Failure = { error: string }
const list = (query = "", cookie = admin) =>
  api<AdminProductListResponse>(env, `/admin/products${query}`, { cookie })
const names = (r: { body: AdminProductListResponse }) =>
  r.body.products.map((p) => p.name).sort()

describe("GET /api/admin/products", () => {
  it("is refused to signed-out people and customers", async () => {
    expect((await api<Failure>(env, "/admin/products")).status).toBe(401)
    expect((await list("", shopper)).status).toBe(403)
  })

  it("lists every status with the admin fields and the counts", async () => {
    const r = await list()
    expect(r.status).toBe(200)
    expect(names(r)).toEqual([
      "Gold ring",
      "Leather handbag",
      "Pearl earrings",
      "Silver ring",
    ])
    expect(r.body.total).toBe(4)
    expect(r.body.counts).toEqual({ all: 4, active: 2, draft: 1, archived: 1 })
    const gold = r.body.products.find((p) => p.id === "p1")
    expect(gold).toMatchObject({
      sku: "JW-RING-001",
      categoryName: "Rings",
      stock: 10,
      imageUrl: "/img/a.jpg",
      imageCount: 1,
      hasDescription: true,
    })
  })

  it("filters by status, category (with its children) and stock", async () => {
    expect(names(await list("?status=draft"))).toEqual(["Pearl earrings"])
    expect(names(await list("?category=jewellery"))).toEqual([
      "Gold ring",
      "Pearl earrings",
      "Silver ring",
    ])
    expect(names(await list("?category=handbags"))).toEqual(["Leather handbag"])
    expect(names(await list("?stock=out"))).toEqual(["Pearl earrings"])
    expect(names(await list("?stock=low"))).toEqual(["Silver ring"])
    expect(names(await list("?stock=in"))).toEqual([
      "Gold ring",
      "Leather handbag",
    ])
    // A category that doesn't exist matches nothing instead of failing.
    expect((await list("?category=nope")).body.total).toBe(0)
  })

  it("finds products missing a photo or a description", async () => {
    expect(names(await list("?missing=photo"))).toEqual([
      "Leather handbag",
      "Pearl earrings",
      "Silver ring",
    ])
    expect(names(await list("?missing=description"))).toEqual([
      "Pearl earrings",
    ])
  })

  it("searches by name and by SKU, drafts included", async () => {
    expect(names(await list("?q=pearl"))).toEqual(["Pearl earrings"])
    expect(names(await list("?q=JW-RING-002"))).toEqual(["Silver ring"])
    expect(names(await list("?q=AC-BAG-001"))).toEqual(["Leather handbag"])
  })

  it("treats search text as words, never as SQL", async () => {
    const r = await list(
      `?q=${encodeURIComponent("'; DROP TABLE products; --")}`
    )
    expect(r.status).toBe(200)
    expect((await list()).body.total).toBe(4)
    expect((await list(`?q=${encodeURIComponent("100%_")}`)).status).toBe(200)
  })

  it("sorts and pages", async () => {
    const byPrice = await list("?sort=price-desc")
    expect(byPrice.body.products.map((p) => p.id)).toEqual([
      "p4",
      "p1",
      "p3",
      "p2",
    ])
    const byName = await list("?sort=name&pageSize=2&page=2")
    expect(byName.body.products.map((p) => p.name)).toEqual([
      "Pearl earrings",
      "Silver ring",
    ])
    expect(byName.body.total).toBe(4)
  })

  it("refuses bad input", async () => {
    for (const q of [
      "?status=gone",
      "?sort=id;drop",
      "?stock=lots",
      "?pageSize=500",
      "?page=0",
    ]) {
      expect((await list(q)).status, q).toBe(400)
    }
  })
})

describe("POST /api/admin/products/status", () => {
  // Publishing needs a description and a photo; p3 was made without them.
  beforeAll(async () => {
    await env.DB.batch([
      env.DB.prepare(
        "UPDATE products SET description = 'Freshwater pearls' WHERE id = 'p3'"
      ),
      env.DB.prepare(
        "INSERT INTO product_images (id, product_id, url, alt) VALUES ('i3', 'p3', '/img/p3.jpg', 'Pearl earrings')"
      ),
    ])
  })
  const post = (body: unknown, cookie = admin) =>
    send<BulkStatusResponse & Failure>(
      env,
      "POST",
      "/admin/products/status",
      body,
      { cookie }
    )
  const auditRows = () =>
    env.DB.prepare(
      "SELECT action, entity_id AS id, before_json AS b, after_json AS a, actor_id FROM audit_log WHERE entity = 'product' ORDER BY rowid"
    ).all<{
      action: string
      id: string
      b: string
      a: string
      actor_id: string
    }>()

  it("is refused to customers", async () => {
    const res = await post({ ids: ["p1"], status: "archived" }, shopper)
    expect(res.status).toBe(403)
    const row = await env.DB.prepare(
      "SELECT status FROM products WHERE id = 'p1'"
    ).first<{ status: string }>()
    expect(row?.status).toBe("active")
  })

  it("moves products, reports where they came from and audits each", async () => {
    const res = await post({
      ids: ["p3", "p1", "p3", "missing"],
      status: "active",
    })
    expect(res.status).toBe(200)
    // p1 was already active, "missing" doesn't exist, p3 is listed once.
    expect(res.body.changed).toEqual([{ id: "p3", from: "draft" }])
    const rows = (await auditRows()).results
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ action: "product.publish", id: "p3" })
    expect(JSON.parse(rows[0]!.b)).toEqual({ status: "draft" })
    expect(JSON.parse(rows[0]!.a)).toEqual({ status: "active" })
    expect(rows[0]!.actor_id).not.toBe("system")
  })

  it("an Undo leaves alone a product that has moved on since", async () => {
    // p3 is active now. An Undo that expects it in draft must not touch it.
    const res = await post({
      ids: ["p3"],
      status: "archived",
      onlyFrom: "draft",
    })
    expect(res.status).toBe(200)
    expect(res.body.changed).toEqual([])
    const row = await env.DB.prepare(
      "SELECT status FROM products WHERE id = 'p3'"
    ).first<{ status: string }>()
    expect(row?.status).toBe("active")
  })

  it("can be undone with the answer it gave", async () => {
    const back = await post({ ids: ["p3"], status: "draft" })
    expect(back.body.changed).toEqual([{ id: "p3", from: "active" }])
    expect(
      (await list("?status=draft")).body.products.map((p) => p.id)
    ).toEqual(["p3"])
    expect((await auditRows()).results.map((r) => r.action)).toEqual([
      "product.publish",
      "product.unpublish",
    ])
  })

  it("changes nothing and writes nothing when everything is already there", async () => {
    const before = (await auditRows()).results.length
    const res = await post({ ids: ["p1", "p2"], status: "active" })
    expect(res.body.changed).toEqual([])
    expect((await auditRows()).results.length).toBe(before)
  })

  it("refuses bad bodies", async () => {
    for (const body of [
      { ids: [], status: "active" },
      { ids: ["p1"], status: "deleted" },
      { ids: ["p1'--"], status: "active" },
      { ids: Array.from({ length: 51 }, (_, i) => `id${i}`), status: "active" },
      { status: "active" },
    ]) {
      expect((await post(body)).status, JSON.stringify(body).slice(0, 40)).toBe(
        400
      )
    }
  })
})

describe("GET /api/admin/products/health", () => {
  const health = (cookie = admin) =>
    api<CatalogueHealthResponse>(env, "/admin/products/health", { cookie })
  const insert = (id: string, sku: string, name: string, status: string) =>
    env.DB.prepare(
      `INSERT INTO products (id, slug, sku, name, category_id, price, stock, status, description)
       VALUES (?, ?, ?, ?, 'rings', 1000, 1, ?, 'x')`
    )
      .bind(id, `slug-${id}`, sku, name, status)
      .run()

  it("is refused to signed-out people and customers", async () => {
    expect((await api<Failure>(env, "/admin/products/health")).status).toBe(401)
    expect((await health(shopper)).status).toBe(403)
  })

  it("counts match the list's missing filters", async () => {
    const r = await health()
    expect(r.status).toBe(200)
    expect(r.body.noPhoto).toBe((await list("?missing=photo")).body.total)
    expect(r.body.noDescription).toBe(
      (await list("?missing=description")).body.total
    )
    expect(r.body.duplicateGroups).toBe(0)
    expect(r.body.duplicateNames).toEqual([])
  })

  it("groups names that differ only in case and spaces, leaving archived out", async () => {
    await insert("d1", "DUP-001", "  gold RING ", "draft")
    // Same name as p1 but archived: not a duplicate.
    await insert("d2", "DUP-002", "Gold ring", "archived")
    // Same name as the archived p4, but p4 doesn't count.
    await insert("d3", "DUP-003", "Leather handbag", "draft")
    try {
      const r = await health()
      expect(r.body.duplicateGroups).toBe(1)
      expect(r.body.duplicateNames).toHaveLength(1)
      const [group] = r.body.duplicateNames
      expect(group?.products.map((p) => p.id).sort()).toEqual(["d1", "p1"])
      expect(group?.products.find((p) => p.id === "d1")).toEqual({
        id: "d1",
        name: "  gold RING ",
        sku: "DUP-001",
        status: "draft",
      })
    } finally {
      await env.DB.prepare(
        "DELETE FROM products WHERE id IN ('d1', 'd2', 'd3')"
      ).run()
    }
  })
})
