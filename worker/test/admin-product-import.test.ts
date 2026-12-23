import { beforeAll, describe, expect, it } from "vitest"

import type {
  AuthResponse,
  ImportApplied,
  ImportPreview,
} from "../../shared/api"
import app from "../index"
import { api, cookieFrom, send, startTestEnv } from "./harness"

// CSV export and import of products (AD2-7).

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
  const a = await make("imp-admin@example.com")
  admin = a.cookie
  await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?")
    .bind(a.id)
    .run()
  shopper = (await make("imp-shopper@x.com")).cookie
  await env.DB.prepare(
    `INSERT INTO products (id, slug, sku, name, category_id, price, sale_price, stock, status, description)
     VALUES ('i1','i1','IMP-1','Old ring','rings',5000,4000,5,'active','=SUM(1)')`
  ).run()
})

type Failure = { error: string }
// The export isn't JSON, so the harness's helpers can't read it.
const exportCsv = () =>
  app.fetch(
    new Request("https://app.test/api/admin/products/export", {
      headers: { Cookie: admin },
    }),
    env
  )
const HEAD = "sku,name,category,price,sale_price,stock\n"
const preview = (csv: string, cookie = admin) =>
  send<ImportPreview & Failure>(
    env,
    "POST",
    "/admin/products/import/preview",
    { csv },
    { cookie }
  )
const run = (csv: string, cookie = admin) =>
  send<ImportApplied & Failure>(
    env,
    "POST",
    "/admin/products/import",
    { csv },
    { cookie }
  )
const count = async (table: string) =>
  (
    await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{
      n: number
    }>()
  )?.n ?? 0

describe("access", () => {
  it("is for admins only", async () => {
    expect((await preview(HEAD + "A,B,rings,1,,1", shopper)).status).toBe(403)
    expect((await run(HEAD + "A,B,rings,1,,1", shopper)).status).toBe(403)
    expect(
      (await api(env, "/admin/products/export", { cookie: shopper })).status
    ).toBe(403)
    expect((await api(env, "/admin/products/export")).status).toBe(401)
  })
})

describe("export", () => {
  it("is a CSV file with the import's columns, and formulas defused", async () => {
    const res = await exportCsv()
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("text/csv")
    expect(res.headers.get("content-disposition")).toContain("attachment")
    const text = await res.text()
    expect(text.split("\r\n")[0]).toBe(
      "sku,name,category,price,sale_price,stock,material,color,description,status"
    )
    expect(text).toContain("IMP-1,Old ring,Rings,5000,4000,5,,,'=SUM(1),active")
  })
})

describe("preview", () => {
  it("lists what would be created, changed or left alone, and saves nothing", async () => {
    const before = await count("products")
    const r = await preview(
      HEAD + "NEW-1,Pearl studs,Earrings,900,,4\nIMP-1,,,6000,,7\nIMP-1X,,,1,,1"
    )
    expect(r.status).toBe(200)
    expect(r.body.fileProblems).toEqual([])
    const [a, b, c] = r.body.rows
    expect(a).toMatchObject({ line: 2, action: "create", problems: [] })
    expect(b).toMatchObject({ line: 3, action: "update" })
    expect(b?.summary).toContain("price NPR 5000 to NPR 6000")
    expect(c?.problems.length).toBeGreaterThan(0)
    expect(r.body).toMatchObject({ creating: 1, updating: 1, blocked: 1 })
    expect(await count("products")).toBe(before)
  })

  it("names every problem, by line", async () => {
    const r = await preview(
      HEAD +
        "A-1,,nowhere,abc,,1\n" +
        "A-1,Dup,rings,10,,1\n" +
        "A-2,Sale,rings,100,100,1\n" +
        "bad sku!,X,rings,10,,1\n" +
        "A-3,X,rings,10,,-4"
    )
    const by = (line: number) =>
      r.body.rows.find((x) => x.line === line)?.problems.join(" ")
    expect(by(2)).toMatch(/name/)
    expect(by(2)).toMatch(/nowhere/)
    expect(by(2)).toMatch(/Price/)
    expect(by(3)).toMatch(/earlier row/)
    expect(by(4)).toMatch(/lower than the price/)
    expect(by(5)).toMatch(/SKU/)
    expect(by(6)).toMatch(/Stock/)
    expect(r.body.blocked).toBe(5)
  })

  it("rejects bad files as a whole", async () => {
    expect((await preview("name,price\nA,1")).body.fileProblems.join()).toMatch(
      /sku/
    )
    expect(
      (await preview("sku,colour\nA,red")).body.fileProblems.join()
    ).toMatch(/Unknown column/)
    expect((await preview('sku\n"A')).body.fileProblems.join()).toMatch(
      /never closed/
    )
    expect((await preview("sku,name")).body.fileProblems.join()).toMatch(
      /no products/
    )
    const many =
      HEAD +
      Array.from({ length: 201 }, (_, i) => `M-${i},N,rings,1,,0`).join("\n")
    expect((await preview(many)).body.fileProblems.join()).toMatch(/up to 200/)
  })
})

describe("import", () => {
  it("creates drafts with stock history and audit, updates existing prices and stock, and never publishes", async () => {
    const movements = await count("stock_movements")
    const r = await run(
      HEAD + "NEW-2,Gold hoop,Earrings,1500,1200,6\nIMP-1,,,6000,,9"
    )
    expect(r.status).toBe(200)
    expect(r.body).toEqual({ created: 1, updated: 1, skipped: 0 })
    const made = await env.DB.prepare(
      "SELECT status, stock, price, sale_price AS sale, slug FROM products WHERE sku = 'NEW-2'"
    ).first<{
      status: string
      stock: number
      price: number
      sale: number
      slug: string
    }>()
    expect(made).toEqual({
      status: "draft",
      stock: 6,
      price: 1500,
      sale: 1200,
      slug: "gold-hoop",
    })
    const old = await env.DB.prepare(
      "SELECT price, sale_price AS sale, stock, status, name FROM products WHERE sku = 'IMP-1'"
    ).first()
    // A present, blank sale price column cell ended the sale; the name was not read.
    expect(old).toEqual({
      price: 6000,
      sale: null,
      stock: 9,
      status: "active",
      name: "Old ring",
    })
    expect((await count("stock_movements")) - movements).toBe(2)
    const audit = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM audit_log WHERE action = 'product.import'"
    ).first<{ n: number }>()
    expect(audit?.n).toBe(2)
  })

  it("is refused, saving nothing, when any row has a problem", async () => {
    const before = await count("products")
    const r = await run(HEAD + "OK-1,Fine,rings,10,,1\nBAD,,rings,10,,1")
    expect(r.status).toBe(409)
    expect(await count("products")).toBe(before)
  })

  it("gives a clash of names its own address, and re-importing the same file changes nothing", async () => {
    const file = HEAD + "CL-1,Gold hoop,Earrings,1500,,6"
    expect((await run(file)).body.created).toBe(1)
    const slug = await env.DB.prepare(
      "SELECT slug FROM products WHERE sku = 'CL-1'"
    ).first<{ slug: string }>()
    expect(slug?.slug).toBe("gold-hoop-cl-1")
    const again = await run(file)
    expect(again.body).toEqual({ created: 0, updated: 0, skipped: 0 })
  })

  it("round-trips an export", async () => {
    const res = await exportCsv()
    const p = await preview(await res.text())
    expect(p.body.fileProblems).toEqual([])
    expect(p.body).toMatchObject({ creating: 0, updating: 0, blocked: 0 })
  })
})
