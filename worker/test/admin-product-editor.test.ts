import { beforeAll, describe, expect, it } from "vitest"

import type {
  AdminProduct,
  AuthResponse,
  BulkStatusResponse,
  CreateProductRequest,
  UpdateProductRequest,
} from "../../shared/api"
import { api, cookieFrom, send, startTestEnv } from "./harness"

// The product editor's API (AD2-2): create, read, save, and the publish check.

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
    return { cookie: cookieFrom(res), id: res.body.user.id }
  }
  const a = await make("editor-admin@example.com")
  admin = a.cookie
  await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?")
    .bind(a.id)
    .run()
  shopper = (await make("editor-shopper@x.com")).cookie
})

type Failure = { error: string }
const NEW: CreateProductRequest = {
  name: "Pearl drop earrings",
  sku: "ED-1",
  description: "Freshwater pearls on silver hooks.",
  categoryId: "earrings",
  price: 2400,
  salePrice: null,
  stock: 5,
  material: "Silver",
  color: null,
  size: null,
  isFeatured: false,
  isBestseller: false,
  seoTitle: null,
  seoDescription: null,
}
const create = (body: unknown, cookie = admin) =>
  send<AdminProduct & Failure>(env, "POST", "/admin/products", body, { cookie })
const read = (id: string, cookie = admin) =>
  api<AdminProduct & Failure>(env, `/admin/products/${id}`, { cookie })
const save = (id: string, body: unknown, cookie = admin) =>
  send<AdminProduct & Failure>(env, "PUT", `/admin/products/${id}`, body, {
    cookie,
  })
const form = (p: AdminProduct): UpdateProductRequest => ({
  name: p.name,
  sku: p.sku,
  slug: p.slug,
  description: p.description,
  categoryId: p.categoryId,
  price: p.price,
  salePrice: p.salePrice,
  stock: p.stock,
  material: p.material,
  color: p.color,
  size: p.size,
  isFeatured: p.isFeatured,
  isBestseller: p.isBestseller,
  seoTitle: p.seoTitle,
  seoDescription: p.seoDescription,
  updatedAt: p.updatedAt,
})
// A photo row is enough for the publish check; the upload itself is tested
// in admin-product-images.test.ts.
const addPhoto = (productId: string) =>
  env.DB.prepare(
    "INSERT INTO product_images (id, product_id, url, alt) VALUES (?, ?, '/img/x.jpg', 'x')"
  )
    .bind(`ph-${productId}`, productId)
    .run()
const count = async (sql: string) =>
  (await env.DB.prepare(sql).first<{ n: number }>())?.n ?? 0

describe("access", () => {
  it("is for admins only", async () => {
    expect((await create(NEW, shopper)).status).toBe(403)
    expect((await read("x", shopper)).status).toBe(403)
    expect((await save("x", {}, shopper)).status).toBe(403)
    expect((await api(env, "/admin/products/x")).status).toBe(401)
  })
})

describe("create", () => {
  it("adds a draft with an address from the name, stock history and an audit row", async () => {
    const movements = await count("SELECT COUNT(*) AS n FROM stock_movements")
    const res = await create(NEW)
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({
      status: "draft",
      slug: "pearl-drop-earrings",
      stock: 5,
      size: null,
      imageCount: 0,
    })
    expect(
      (await count("SELECT COUNT(*) AS n FROM stock_movements")) - movements
    ).toBe(1)
    const audit = await count(
      `SELECT COUNT(*) AS n FROM audit_log WHERE action = 'product.create' AND entity_id = '${res.body.id}'`
    )
    expect(audit).toBe(1)
    // A draft is not in the shop.
    expect(
      (await api<Failure>(env, "/products/pearl-drop-earrings")).status
    ).toBe(404)
  })

  it("gives a second product with the same name its own address", async () => {
    const res = await create({
      ...NEW,
      sku: "ED-1B",
      name: "Pearl drop earrings",
    })
    expect(res.status).toBe(201)
    expect(res.body.slug).toBe("pearl-drop-earrings-ed-1b")
  })

  it("names the problem for a bad form", async () => {
    const bad = async (patch: object, text: RegExp) => {
      const r = await create({ ...NEW, sku: "ED-X", ...patch })
      expect(r.status, JSON.stringify(patch)).toBe(400)
      expect(r.body.error).toMatch(text)
    }
    await bad({ name: "  " }, /name/i)
    await bad({ price: 0 }, /price/i)
    await bad({ price: 100, salePrice: 100 }, /lower than the price/)
    await bad({ stock: -1 }, /stock|number/i)
    await bad({ categoryId: "nope" }, /category/i)
    await bad({ sku: "bad sku!" }, /SKU/)
    await bad({ seoTitle: "x".repeat(71) }, /search title/i)
    await bad({ slug: "Not A Slug" }, /lower-case/)
  })

  it("refuses a SKU that is taken", async () => {
    const r = await create({ ...NEW, name: "Other" })
    expect(r.status).toBe(409)
    expect(r.body.error).toMatch(/SKU/)
  })
})

describe("save", () => {
  it("saves every field, records only what changed, and stock with its reason", async () => {
    const made = await create({ ...NEW, sku: "ED-2", name: "Gold hoop" })
    const p = made.body
    const res = await save(p.id, {
      ...form(p),
      price: 3000,
      salePrice: 2500,
      size: "Medium",
      isFeatured: true,
      stock: 9,
      reason: "received",
    })
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({
      price: 3000,
      salePrice: 2500,
      size: "Medium",
      isFeatured: true,
      stock: 9,
    })
    const audit = await env.DB.prepare(
      "SELECT before_json AS b, after_json AS a FROM audit_log WHERE action = 'product.update' AND entity_id = ?"
    )
      .bind(p.id)
      .first<{ b: string; a: string }>()
    expect(JSON.parse(audit!.a)).toEqual({
      price: 3000,
      salePrice: 2500,
      size: "Medium",
      isFeatured: true,
      stock: 9,
    })
    expect(JSON.parse(audit!.b)).toEqual({
      price: 2400,
      salePrice: null,
      size: null,
      isFeatured: false,
      stock: 5,
    })
    const move = await env.DB.prepare(
      "SELECT delta, stock_after AS after, reason FROM stock_movements WHERE product_id = ? ORDER BY rowid DESC LIMIT 1"
    )
      .bind(p.id)
      .first()
    expect(move).toEqual({ delta: 4, after: 9, reason: "received" })
  })

  it("writes nothing when nothing changed", async () => {
    const p = (await create({ ...NEW, sku: "ED-3", name: "Same" })).body
    const audits = await count("SELECT COUNT(*) AS n FROM audit_log")
    const res = await save(p.id, form(p))
    expect(res.status).toBe(200)
    expect(res.body.updatedAt).toBe(p.updatedAt)
    expect(await count("SELECT COUNT(*) AS n FROM audit_log")).toBe(audits)
  })

  it("refuses a save made from an old copy, and changes nothing", async () => {
    const p = (await create({ ...NEW, sku: "ED-4", name: "Stale" })).body
    await env.DB.prepare(
      "UPDATE products SET updated_at = '2030-01-01T00:00:00.000Z' WHERE id = ?"
    )
      .bind(p.id)
      .run()
    const res = await save(p.id, { ...form(p), price: 1 + p.price })
    expect(res.status).toBe(409)
    expect((await read(p.id)).body.price).toBe(p.price)
  })

  it("refuses a SKU or address another product uses", async () => {
    const p = (await create({ ...NEW, sku: "ED-5", name: "Clash" })).body
    expect((await save(p.id, { ...form(p), sku: "ED-1" })).status).toBe(409)
    expect(
      (await save(p.id, { ...form(p), slug: "pearl-drop-earrings" })).status
    ).toBe(409)
  })

  it("doesn't let a published product lose its description", async () => {
    const p = (await create({ ...NEW, sku: "ED-6", name: "Live one" })).body
    await addPhoto(p.id)
    await send(
      env,
      "POST",
      "/admin/products/status",
      { ids: [p.id], status: "active" },
      { cookie: admin }
    )
    const r = await save(p.id, {
      ...form((await read(p.id)).body),
      description: "",
    })
    expect(r.status).toBe(400)
  })

  it("404s for a product that doesn't exist", async () => {
    expect((await read("missing")).status).toBe(404)
    expect(
      (
        await save("missing", {
          ...form({
            ...NEW,
            id: "m",
            slug: "m",
            status: "draft",
            imageCount: 0,
            updatedAt: "x",
          } as AdminProduct),
        })
      ).status
    ).toBe(404)
  })
})

describe("publishing needs a description and a photo", () => {
  it("skips a product without one and says why", async () => {
    const bare = (
      await create({ ...NEW, sku: "ED-7", name: "Bare", description: "" })
    ).body
    const ready = (await create({ ...NEW, sku: "ED-8", name: "Ready" })).body
    await addPhoto(ready.id)
    const r = await send<BulkStatusResponse>(
      env,
      "POST",
      "/admin/products/status",
      { ids: [bare.id, ready.id], status: "active" },
      { cookie: admin }
    )
    expect(r.body.changed.map((c) => c.id)).toEqual([ready.id])
    expect(r.body.blocked).toEqual([
      {
        id: bare.id,
        name: "Bare",
        reason: "Add a description and a photo first.",
      },
    ])
    expect((await read(bare.id)).body.status).toBe("draft")
    // Unpublishing and archiving never need one.
    const back = await send<BulkStatusResponse>(
      env,
      "POST",
      "/admin/products/status",
      { ids: [bare.id], status: "archived" },
      { cookie: admin }
    )
    expect(back.body.changed).toHaveLength(1)
  })
})
