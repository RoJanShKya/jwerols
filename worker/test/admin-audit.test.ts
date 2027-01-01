import { beforeAll, describe, expect, it } from "vitest"

import type {
  AuditExportResponse,
  AuditListResponse,
  AuthResponse,
} from "../../shared/api"
import { describeAudit, describeChanges } from "../../shared/audit"
import { api, cookieFrom, send, startTestEnv } from "./harness"

// The activity log: reading it with filters, and the CSV export (AD6-4).

let env: Env
let admin: string
let adminId: string
let shopper: string
let shopperId: string

async function signUp(email: string) {
  const res = await send<AuthResponse>(
    env,
    "POST",
    "/auth/signup",
    { name: email.split("@")[0], email, password: "correct horse battery" },
    { headers: { "CF-Connecting-IP": `203.0.113.${email.length}` } }
  )
  return { cookie: cookieFrom(res), id: res.body.user.id }
}

const row = (
  id: string,
  at: string,
  actor: string,
  action: string,
  entity: string,
  entityId: string,
  before: unknown,
  after: unknown
) =>
  env.DB.prepare(
    `INSERT INTO audit_log (id, at, actor_id, action, entity, entity_id, before_json, after_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      at,
      actor,
      action,
      entity,
      entityId,
      before === null ? null : JSON.stringify(before),
      after === null ? null : JSON.stringify(after)
    )
    .run()

beforeAll(async () => {
  ;({ env } = await startTestEnv())
  ;({ cookie: admin, id: adminId } = await signUp("audit-admin@example.com"))
  await env.DB.prepare(
    "UPDATE users SET role = 'admin' WHERE email = 'audit-admin@example.com'"
  ).run()
  ;({ cookie: shopper, id: shopperId } = await signUp("audit-shop@x.com"))
  await env.DB.prepare(
    `INSERT INTO products (id, slug, sku, name, category_id, price, stock, status, description)
     VALUES ('ap1', 'audit-ring', 'AU-1', 'Audit ring', 'rings', 5000, 3, 'draft', '')`
  ).run()
  // Oldest first. a5 is the app's own job; a6 names a product that's gone.
  await row(
    "a1",
    "2026-12-01T10:00:00.000Z",
    adminId,
    "product.create",
    "product",
    "ap1",
    null,
    { name: "Audit ring", price: 5000 }
  )
  await row(
    "a2",
    "2026-12-02T10:00:00.000Z",
    adminId,
    "product.edit",
    "product",
    "ap1",
    { price: 5000 },
    { price: 4500 }
  )
  await row(
    "a3",
    "2026-12-03T10:00:00.000Z",
    adminId,
    "category.update",
    "category",
    "rings",
    { name: "Ring" },
    { name: "Rings" }
  )
  await row(
    "a4",
    "2026-12-04T10:00:00.000Z",
    shopperId,
    "user.password.change",
    "user",
    shopperId,
    null,
    null
  )
  await row(
    "a5",
    "2026-12-05T10:00:00.000Z",
    "system",
    "product.archive",
    "product",
    "ap1",
    { status: "draft" },
    { status: "archived" }
  )
  await row(
    "a6",
    "2026-12-06T10:00:00.000Z",
    adminId,
    "product.update",
    "product",
    "gone",
    { stock: 1 },
    { stock: 2 }
  )
})

type Failure = { error: string; code?: string }
const list = (query = "", cookie = admin) =>
  api<AuditListResponse>(env, `/admin/audit${query}`, { cookie })
// Rows made by signing up and the export are left out, so counts stay fixed.
const ids = (r: { body: AuditListResponse }) =>
  r.body.entries.map((e) => e.id).filter((id) => /^a\d$/.test(id))
const exportCsv = (body: unknown, cookie = admin) =>
  send<AuditExportResponse & Failure>(
    env,
    "POST",
    "/admin/audit/export",
    body,
    {
      cookie,
    }
  )

describe("GET /api/admin/audit", () => {
  it("is refused to signed-out people and customers", async () => {
    expect((await api<Failure>(env, "/admin/audit")).status).toBe(401)
    expect((await list("", shopper)).status).toBe(403)
  })

  it("lists newest first with the actor and the record's name today", async () => {
    const r = await list()
    expect(r.status).toBe(200)
    expect(ids(r)).toEqual(["a6", "a5", "a4", "a3", "a2", "a1"])
    const edit = r.body.entries.find((e) => e.id === "a2")
    expect(edit).toMatchObject({
      action: "product.edit",
      entityName: "Audit ring",
      before: { price: 5000 },
      after: { price: 4500 },
      actor: { id: adminId, email: "audit-admin@example.com", role: "admin" },
    })
    expect(r.body.entries.find((e) => e.id === "a3")?.entityName).toBe("Rings")
    expect(r.body.entries.find((e) => e.id === "a4")?.entityName).toBe(
      "audit-shop"
    )
    // The app's own job has no person; a deleted record has no name.
    expect(r.body.entries.find((e) => e.id === "a5")).toMatchObject({
      actor: null,
      actorId: "system",
    })
    expect(r.body.entries.find((e) => e.id === "a6")?.entityName).toBeNull()
    expect(r.body.people.map((p) => p.id).sort()).toEqual(
      [adminId, shopperId].sort()
    )
    expect(r.body.pageSize).toBe(50)
  })

  it("filters by who, record, action and time", async () => {
    expect(ids(await list(`?who=${shopperId}`))).toEqual(["a4"])
    expect(ids(await list("?who=admins"))).toEqual(["a6", "a3", "a2", "a1"])
    expect(ids(await list("?who=system"))).toEqual(["a5"])
    expect(ids(await list("?entity=category"))).toEqual(["a3"])
    expect(ids(await list("?entity=product&entityId=ap1"))).toEqual([
      "a5",
      "a2",
      "a1",
    ])
    expect(ids(await list("?action=product.edit"))).toEqual(["a2"])
    // From is inclusive, to is exclusive.
    expect(
      ids(
        await list("?from=2026-12-02T10:00:00.000Z&to=2026-12-04T10:00:00.000Z")
      )
    ).toEqual(["a3", "a2"])
    const counted = await list("?entity=product")
    expect(counted.body.total).toBe(4)
  })

  it("refuses bad filters", async () => {
    for (const query of [
      "?entity=orders",
      "?who=x'--",
      "?action=DROP TABLE",
      "?from=yesterday",
      "?page=0",
    ]) {
      expect((await list(query)).status, query).toBe(400)
    }
  })
})

describe("POST /api/admin/audit/export", () => {
  it("is refused to customers", async () => {
    expect((await exportCsv({}, shopper)).status).toBe(403)
  })

  it("asks for the password again once the sign-in is old", async () => {
    const old = new Date(Date.now() - 60 * 60_000).toISOString()
    await env.DB.prepare(
      "UPDATE sessions SET created_at = ?, reauthed_at = NULL WHERE user_id = ?"
    )
      .bind(old, adminId)
      .run()
    const refused = await exportCsv({})
    expect(refused.status).toBe(403)
    expect(refused.body.code).toBe("reauth_required")
    await env.DB.prepare(
      "UPDATE sessions SET reauthed_at = ? WHERE user_id = ?"
    )
      .bind(new Date().toISOString(), adminId)
      .run()
  })

  it("exports the filtered rows in plain words and records the export", async () => {
    const res = await exportCsv({ entity: "product", entityId: "ap1" })
    expect(res.status).toBe(200)
    expect(res.body.rows).toBe(3)
    expect(res.body.capped).toBe(false)
    expect(res.body.filename).toMatch(/^activity-\d{4}-\d{2}-\d{2}\.csv$/)
    const lines = res.body.csv.trim().split("\r\n")
    expect(lines[0]).toBe(
      "time,who,who_email,action,summary,record_type,record_id,record_name,before,after"
    )
    expect(lines).toHaveLength(4)
    expect(lines[1]).toContain("System")
    expect(lines[2]).toContain(
      "Changed price or stock. Price: NPR 5,000 → NPR 4,500"
    )
    expect(lines[2]).toContain("audit-admin@example.com")

    const logged = await env.DB.prepare(
      "SELECT actor_id, after_json FROM audit_log WHERE action = 'audit.export'"
    ).all<{ actor_id: string; after_json: string }>()
    expect(logged.results).toHaveLength(1)
    expect(logged.results[0]?.actor_id).toBe(adminId)
    expect(JSON.parse(logged.results[0]?.after_json ?? "{}")).toEqual({
      filters: { entity: "product", entityId: "ap1" },
      rows: 3,
    })
  })

  it("refuses bad filters", async () => {
    expect((await exportCsv({ entity: "thing" })).status).toBe(400)
  })
})

describe("describeAudit and describeChanges", () => {
  it("reads each change in plain words", () => {
    expect(
      describeChanges(
        { price: 5000, salePrice: null },
        { price: 4500, salePrice: 3999 }
      )
    ).toEqual([
      "Price: NPR 5,000 → NPR 4,500",
      "Discounted price: none → NPR 3,999",
    ])
    expect(describeChanges({ status: "draft" }, { status: "active" })).toEqual([
      "Status: draft → published",
    ])
    expect(
      describeChanges(null, { name: "Gold ring", isBestseller: true })
    ).toEqual(["Name: “Gold ring”", "Bestseller: yes"])
    expect(describeChanges({ imageId: "i1", alt: "Ring" }, null)).toEqual([
      "Photo description: “Ring” (removed)",
    ])
    expect(
      describeChanges({ order: ["a", "b"] }, { order: ["b", "a"] })
    ).toEqual(["Order changed"])
    expect(describeChanges(null, { password: "[hidden]" })).toEqual([
      "Password: hidden",
    ])
    expect(describeChanges(null, { truncated: true, size: 9000 })).toEqual([
      "Too large to show in full",
    ])
  })

  it("keeps an unknown action readable", () => {
    expect(
      describeAudit({
        action: "order.ship",
        before: null,
        after: { trackingNo: "X1" },
      })
    ).toBe("order.ship. Tracking No: “X1”")
    expect(
      describeAudit({
        action: "user.password.change",
        before: null,
        after: null,
      })
    ).toBe("Changed their password")
  })
})
