import { beforeAll, beforeEach, describe, expect, it } from "vitest"

import type {
  AuthResponse,
  BulkEditApplied,
  BulkEditPreview,
  RestoreResponse,
} from "../../shared/api"
import { writeStatements } from "../routes/admin-product-edits"
import { api, cookieFrom, send, startTestEnv } from "./harness"

// Price and stock edits, the preview, Undo, and their records (AD2-4).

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
  const a = await make("edits-admin@example.com")
  admin = a.cookie
  await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?")
    .bind(a.id)
    .run()
  shopper = (await make("edits-shopper@x.com")).cookie
})

// The stock history can't be erased (it is append-only), so the two products
// are made once and put back before every test, and the counts below only
// look at rows written since the test began.
let baseMovement = 0
let baseAudit = 0
beforeAll(async () => {
  await env.DB.prepare(
    `INSERT INTO products (id, slug, sku, name, category_id, price, status)
     VALUES ('e1','e1','E-1','Gold ring','rings',5000,'active'),
            ('e2','e2','E-2','Silver ring','rings',4000,'active')`
  ).run()
})
beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE products SET price = 5000, sale_price = NULL, stock = 10,
              updated_at = '2026-01-01T00:00:00.000Z' WHERE id = 'e1'`
    ),
    env.DB.prepare(
      `UPDATE products SET price = 4000, sale_price = 3000, stock = 2,
              updated_at = '2026-01-01T00:00:00.000Z' WHERE id = 'e2'`
    ),
  ])
  const max = (table: string) =>
    env.DB.prepare(`SELECT COALESCE(MAX(rowid), 0) AS n FROM ${table}`)
      .first<{ n: number }>()
      .then((r) => r?.n ?? 0)
  baseMovement = await max("stock_movements")
  baseAudit = await max("audit_log")
})

type Failure = { error: string }
const bulk = (body: unknown, cookie = admin, path = "bulk-edit") =>
  send<BulkEditApplied & BulkEditPreview & Failure>(
    env,
    "POST",
    `/admin/products/${path}`,
    body,
    { cookie }
  )
const preview = (body: unknown) => bulk(body, admin, "bulk-edit/preview")
const quick = (id: string, body: unknown, cookie = admin) =>
  send<BulkEditApplied & Failure>(env, "PATCH", `/admin/products/${id}`, body, {
    cookie,
  })
const restore = (items: unknown) =>
  send<RestoreResponse & Failure>(
    env,
    "POST",
    "/admin/products/restore",
    { items },
    { cookie: admin }
  )
const product = (id: string) =>
  env.DB.prepare(
    "SELECT price, sale_price AS salePrice, stock, updated_at AS updatedAt FROM products WHERE id = ?"
  )
    .bind(id)
    .first<{
      price: number
      salePrice: number | null
      stock: number
      updatedAt: string
    }>()
const one = (sql: string, ...args: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...args)
    .first<{ n: number }>()
    .then((r) => r?.n ?? 0)
const movements = (where = "1 = 1") =>
  one(
    `SELECT COUNT(*) AS n FROM stock_movements WHERE rowid > ${baseMovement} AND ${where}`
  )
const audits = (where = "1 = 1") =>
  one(
    `SELECT COUNT(*) AS n FROM audit_log WHERE rowid > ${baseAudit} AND ${where}`
  )

describe("access", () => {
  it("is refused to signed-out people and customers on every route", async () => {
    const body = { ids: ["e1"], price: { mode: "set", value: 1 } }
    for (const path of ["bulk-edit", "bulk-edit/preview"]) {
      expect((await bulk(body, shopper, path)).status, path).toBe(403)
      expect(
        (await send<Failure>(env, "POST", `/admin/products/${path}`, body))
          .status
      ).toBe(401)
    }
    expect(
      (await quick("e1", { price: 1, updatedAt: "x" }, shopper)).status
    ).toBe(403)
    expect(
      (
        await restore([
          { id: "e1", price: 1, salePrice: null, stock: 1, updatedAt: "x" },
        ])
      ).status
    ).toBe(200)
    expect((await api<Failure>(env, "/admin/products")).status).toBe(401)
    expect((await product("e1"))?.price).toBe(5000)
  })

  it("keeps Undo behind the admin guard too", async () => {
    const res = await send<Failure>(
      env,
      "POST",
      "/admin/products/restore",
      {
        items: [
          { id: "e1", price: 1, salePrice: null, stock: 1, updatedAt: "x" },
        ],
      },
      { cookie: shopper }
    )
    expect(res.status).toBe(403)
  })
})

describe("preview", () => {
  it("shows before and after for each product and saves nothing", async () => {
    const r = await preview({
      ids: ["e1", "e2"],
      price: { mode: "percent", value: 10 },
    })
    expect(r.status).toBe(200)
    expect(
      r.body.items.map((i) => [i.id, i.before.price, i.after.price])
    ).toEqual([
      ["e1", 5000, 5500],
      ["e2", 4000, 4400],
    ])
    expect(r.body).toMatchObject({ changing: 2, blocked: 0, unchanged: 0 })
    expect((await product("e1"))?.price).toBe(5000)
    expect(await audits("action = 'product.edit'")).toBe(0)
  })

  it("flags the products that can't change and the ones already there", async () => {
    const r = await preview({
      ids: ["e1", "e2"],
      stock: { mode: "add", value: -5 },
    })
    expect(r.body).toMatchObject({ changing: 1, blocked: 1, unchanged: 0 })
    expect(r.body.items.find((i) => i.id === "e2")?.problems).toEqual([
      "Stock would go below 0.",
    ])
    const same = await preview({
      ids: ["e1"],
      price: { mode: "set", value: 5000 },
    })
    expect(same.body).toMatchObject({ changing: 0, unchanged: 1 })
  })
})

describe("bulk edit", () => {
  it("saves prices, writes one audit row each, and reports the new revision", async () => {
    const r = await bulk({
      ids: ["e1", "e2"],
      price: { mode: "add", value: 500 },
    })
    expect(r.status).toBe(200)
    expect(r.body.applied.map((a) => [a.id, a.after.price])).toEqual([
      ["e1", 5500],
      ["e2", 4500],
    ])
    expect(r.body.skipped).toEqual([])
    const e1 = await product("e1")
    expect(e1?.price).toBe(5500)
    expect(e1?.updatedAt).toBe(r.body.applied[0]?.updatedAt)
    const rows = await env.DB.prepare(
      `SELECT entity_id AS id, before_json AS b, after_json AS a FROM audit_log WHERE action = 'product.edit' AND rowid > ${baseAudit} ORDER BY entity_id`
    ).all<{ id: string; b: string; a: string }>()
    expect(rows.results).toHaveLength(2)
    // Only what changed is recorded.
    expect(JSON.parse(rows.results[0]!.b)).toEqual({ price: 5000 })
    expect(JSON.parse(rows.results[0]!.a)).toEqual({ price: 5500 })
    expect(await movements()).toBe(0)
  })

  it("records a stock movement with the reason, the change and the new level", async () => {
    await bulk({
      ids: ["e1"],
      stock: { mode: "add", value: -4 },
      reason: "damaged",
    })
    const m = await env.DB.prepare(
      `SELECT product_id, delta, stock_after, reason, actor_id FROM stock_movements WHERE rowid > ${baseMovement}`
    ).first<{
      product_id: string
      delta: number
      stock_after: number
      reason: string
      actor_id: string
    }>()
    expect(m).toMatchObject({
      product_id: "e1",
      delta: -4,
      stock_after: 6,
      reason: "damaged",
    })
    expect(m?.actor_id).not.toBe("system")
    expect((await product("e1"))?.stock).toBe(6)
  })

  it("defaults the reason to correction", async () => {
    await bulk({ ids: ["e1"], stock: { mode: "set", value: 12 } })
    const m = await env.DB.prepare(
      `SELECT delta, reason FROM stock_movements WHERE rowid > ${baseMovement}`
    ).first()
    expect(m).toMatchObject({ delta: 2, reason: "correction" })
  })

  it("saves the products that can change and skips the ones that can't, saying why", async () => {
    const r = await bulk({
      ids: ["e1", "e2"],
      stock: { mode: "add", value: -5 },
    })
    expect(r.body.applied.map((a) => a.id)).toEqual(["e1"])
    expect(r.body.skipped).toEqual([
      { id: "e2", name: "Silver ring", reason: "Stock would go below 0." },
    ])
    expect((await product("e2"))?.stock).toBe(2)
    expect(await audits("entity_id = 'e2'")).toBe(0)
  })

  it("writes nothing for a product that already has those values", async () => {
    const r = await bulk({ ids: ["e1"], price: { mode: "set", value: 5000 } })
    expect(r.body).toMatchObject({ applied: [], unchanged: 1 })
    expect(await audits("action = 'product.edit'")).toBe(0)
  })

  it("treats a missing id as skipped, and a repeated id once", async () => {
    const r = await bulk({
      ids: ["e1", "e1", "nope"],
      price: { mode: "add", value: 100 },
    })
    expect(r.body.applied).toHaveLength(1)
    expect(r.body.skipped.map((s) => s.id)).toEqual(["nope"])
    expect((await product("e1"))?.price).toBe(5100)
  })

  it("refuses bad bodies", async () => {
    const bad: unknown[] = [
      { ids: [], price: { mode: "set", value: 10 } },
      { ids: ["e1"] },
      { ids: ["e1"], price: { mode: "set", value: 0 } },
      { ids: ["e1"], price: { mode: "set", value: 1.5 } },
      { ids: ["e1"], price: { mode: "percent", value: -100 } },
      { ids: ["e1"], price: { mode: "add", value: 0 } },
      { ids: ["e1"], price: { mode: "double", value: 2 } },
      { ids: ["e1"], salePrice: { mode: "percentOff", value: 100 } },
      { ids: ["e1"], stock: { mode: "set", value: -1 } },
      { ids: ["e1"], stock: { mode: "set", value: 10 }, reason: "stolen" },
      { ids: ["e1'--"], price: { mode: "set", value: 10 } },
      {
        ids: Array.from({ length: 51 }, (_, i) => `x${i}`),
        price: { mode: "set", value: 10 },
      },
    ]
    for (const body of bad) {
      expect((await bulk(body)).status, JSON.stringify(body).slice(0, 60)).toBe(
        400
      )
      expect((await preview(body)).status).toBe(400)
    }
    expect((await product("e1"))?.price).toBe(5000)
  })
})

describe("edit one product", () => {
  it("changes only the fields sent, and removes a sale with null", async () => {
    const before = await product("e2")
    const r = await quick("e2", {
      salePrice: null,
      stock: 7,
      reason: "received",
      updatedAt: before!.updatedAt,
    })
    expect(r.status).toBe(200)
    expect(await product("e2")).toMatchObject({
      price: 4000,
      salePrice: null,
      stock: 7,
    })
    expect(r.body.applied[0]).toMatchObject({
      before: { salePrice: 3000, stock: 2 },
      after: { salePrice: null, stock: 7 },
    })
    expect(
      await one(
        `SELECT delta AS n FROM stock_movements WHERE rowid > ${baseMovement} AND product_id = 'e2'`
      )
    ).toBe(5)
  })

  it("answers 409 when the product changed since the page read it, and saves nothing", async () => {
    const r = await quick("e1", {
      price: 1234,
      updatedAt: "2025-01-01T00:00:00.000Z",
    })
    expect(r.status).toBe(409)
    expect((await product("e1"))?.price).toBe(5000)
    expect(await audits("entity_id = 'e1'")).toBe(0)
  })

  it("says what is wrong instead of saving", async () => {
    const at = (await product("e1"))!.updatedAt
    const r = await quick("e1", { salePrice: 6000, updatedAt: at })
    expect(r.status).toBe(400)
    expect(r.body.error).toBe("The discounted price must be lower than the price.")
    expect((await quick("nope", { price: 5, updatedAt: at })).status).toBe(404)
    expect((await quick("e1", { updatedAt: at })).status).toBe(400)
    expect(
      (await quick("e1", { price: 5000, updatedAt: at })).body.unchanged
    ).toBe(1)
  })
})

describe("the guard on the write itself", () => {
  it("leaves no stock row and no audit row, and changes nothing, for a stale revision", async () => {
    const [row] = (
      await env.DB.prepare(
        "SELECT id, name, sku, price, sale_price AS salePrice, stock, updated_at AS updatedAt FROM products WHERE id = 'e1'"
      ).all()
    ).results as never[]
    const r = row as {
      id: string
      price: number
      salePrice: number | null
      stock: number
    }
    const stale = {
      row: { ...(r as object), updatedAt: "2020-01-01T00:00:00.000Z" } as never,
      before: { price: 5000, salePrice: null, stock: 10 },
      after: { price: 1, salePrice: null, stock: 99 },
      action: "product.edit",
      reason: "received" as const,
    }
    const results = await env.DB.batch(
      writeStatements(
        env.DB,
        { id: "tester" },
        stale,
        "2026-02-02T00:00:00.000Z"
      )
    )
    expect(results[0]?.meta.changes).toBe(0)
    expect(await product("e1")).toMatchObject({ price: 5000, stock: 10 })
    expect(await movements()).toBe(0)
    expect(await audits("entity_id = 'e1'")).toBe(0)
  })
})

describe("undo", () => {
  it("puts price, sale and stock back and records it", async () => {
    const edit = await bulk({
      ids: ["e1", "e2"],
      price: { mode: "percent", value: 20 },
      stock: { mode: "add", value: 3 },
    })
    const items = edit.body.applied.map((a) => ({
      id: a.id,
      ...a.before,
      updatedAt: a.updatedAt,
    }))
    const r = await restore(items)
    expect(r.body).toEqual({ restored: 2, skipped: 0 })
    expect(await product("e1")).toMatchObject({ price: 5000, stock: 10 })
    expect(await product("e2")).toMatchObject({
      price: 4000,
      salePrice: 3000,
      stock: 2,
    })
    expect(await audits("action = 'product.restore'")).toBe(2)
    // Two movements out, two back in: the history explains the stock.
    expect(await movements()).toBe(4)
    expect(
      await one(
        `SELECT SUM(delta) AS n FROM stock_movements WHERE rowid > ${baseMovement} AND product_id = 'e1'`
      )
    ).toBe(0)
  })

  it("skips a product that was changed again after the edit", async () => {
    const edit = await bulk({
      ids: ["e1", "e2"],
      price: { mode: "add", value: 100 },
    })
    const items = edit.body.applied.map((a) => ({
      id: a.id,
      ...a.before,
      updatedAt: a.updatedAt,
    }))
    // Someone changes e1 afterwards.
    await quick("e1", {
      price: 9999,
      updatedAt: edit.body.applied[0]!.updatedAt,
    })
    const r = await restore(items)
    expect(r.body).toEqual({ restored: 1, skipped: 1 })
    expect((await product("e1"))?.price).toBe(9999)
    expect((await product("e2"))?.price).toBe(4000)
  })

  it("refuses values that break the rules", async () => {
    const at = (await product("e1"))!.updatedAt
    expect(
      (
        await restore([
          { id: "e1", price: 100, salePrice: 100, stock: 1, updatedAt: at },
        ])
      ).status
    ).toBe(400)
    expect(
      (
        await restore([
          { id: "e1", price: 100, salePrice: null, stock: -1, updatedAt: at },
        ])
      ).status
    ).toBe(400)
    expect((await restore([])).status).toBe(400)
  })
})

describe("the history can't be rewritten", () => {
  it("refuses to change or remove a stock movement", async () => {
    await bulk({ ids: ["e1"], stock: { mode: "add", value: 1 } })
    await expect(
      env.DB.prepare("UPDATE stock_movements SET delta = 5").run()
    ).rejects.toThrow(/append-only/)
    await expect(
      env.DB.prepare("DELETE FROM stock_movements").run()
    ).rejects.toThrow(/append-only/)
  })
})
