import { beforeAll, describe, expect, it } from "vitest"

import { auditJson, auditStatement, SYSTEM_ACTOR } from "../audit"
import { startTestEnv } from "./harness"

let env: Env
beforeAll(async () => {
  ;({ env } = await startTestEnv())
  // A plain table to change, so the tests don't depend on any feature.
  await env.DB.exec(
    "CREATE TABLE audit_demo (id TEXT PRIMARY KEY, price INTEGER NOT NULL CHECK (price >= 0), revision INTEGER NOT NULL DEFAULT 1)"
  )
  await env.DB.exec(
    "INSERT INTO audit_demo (id, price) VALUES ('a', 100), ('b', 200)"
  )
})

type Row = {
  id: string
  at: string
  actor_id: string
  action: string
  entity: string
  entity_id: string
  before_json: string | null
  after_json: string | null
}

const rowsFor = (entityId: string) =>
  env.DB.prepare(
    "SELECT * FROM audit_log WHERE entity_id = ? ORDER BY at, rowid"
  )
    .bind(entityId)
    .all<Row>()
    .then((r) => r.results)

const admin = { id: "admin-1" }

describe("auditStatement", () => {
  it("records who, what, before and after, with a server-stamped time", async () => {
    await env.DB.batch([
      env.DB.prepare("UPDATE audit_demo SET price = 150 WHERE id = 'a'"),
      auditStatement(env.DB, admin, {
        action: "product.update",
        entity: "product",
        entityId: "a",
        before: { price: 100 },
        after: { price: 150 },
      }),
    ])
    const [row, ...rest] = await rowsFor("a")
    expect(rest).toHaveLength(0)
    expect(row).toMatchObject({
      actor_id: "admin-1",
      action: "product.update",
      entity: "product",
      before_json: '{"price":100}',
      after_json: '{"price":150}',
    })
    expect(row.id).toMatch(/^[0-9a-f-]{36}$/)
    // Stamped by the database, in the app's usual ISO format.
    expect(row.at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)
  })

  it("saves the change and its record together, or neither", async () => {
    // The second statement breaks the CHECK, so the whole batch is undone,
    // including the audit row that came before it.
    await expect(
      env.DB.batch([
        env.DB.prepare("UPDATE audit_demo SET price = 1 WHERE id = 'b'"),
        auditStatement(env.DB, admin, {
          action: "product.update",
          entity: "product",
          entityId: "b",
          after: { price: 1 },
        }),
        env.DB.prepare("UPDATE audit_demo SET price = -5 WHERE id = 'b'"),
      ])
    ).rejects.toThrow(/CHECK/i)
    expect(await rowsFor("b")).toHaveLength(0)
    const b = await env.DB.prepare(
      "SELECT price FROM audit_demo WHERE id = 'b'"
    ).first<{
      price: number
    }>()
    expect(b?.price).toBe(200)
  })

  it("leaves no record when the guarded write changed nothing", async () => {
    // A stale revision: the UPDATE matches no row, so nothing happened.
    await env.DB.batch([
      env.DB.prepare(
        "UPDATE audit_demo SET price = 999 WHERE id = 'b' AND revision = 7"
      ),
      auditStatement(env.DB, admin, {
        action: "product.update",
        entity: "product",
        entityId: "b",
        after: { price: 999 },
      }),
    ])
    expect(await rowsFor("b")).toHaveLength(0)

    // The same statement with the right revision is recorded.
    await env.DB.batch([
      env.DB.prepare(
        "UPDATE audit_demo SET price = 210 WHERE id = 'b' AND revision = 1"
      ),
      auditStatement(env.DB, admin, {
        action: "product.update",
        entity: "product",
        entityId: "b",
        after: { price: 210 },
      }),
    ])
    expect(await rowsFor("b")).toHaveLength(1)
  })

  it("can record an event that follows no write", async () => {
    await env.DB.batch([
      auditStatement(
        env.DB,
        SYSTEM_ACTOR,
        { action: "export.download", entity: "orders", entityId: "all" },
        { onlyIfChanged: false }
      ),
    ])
    const [row] = await rowsFor("all")
    expect(row).toMatchObject({
      actor_id: "system",
      before_json: null,
      after_json: null,
    })
  })

  it("keeps the actor's id after the account is deleted", async () => {
    await env.DB.prepare(
      "INSERT INTO users (id, email, name, password_hash, password_salt, password_iterations) VALUES ('gone-1', 'gone@example.com', 'Gone', 'h', 's', 1)"
    ).run()
    await env.DB.batch([
      auditStatement(
        env.DB,
        { id: "gone-1" },
        { action: "note.add", entity: "order", entityId: "o-gone" },
        { onlyIfChanged: false }
      ),
    ])
    await env.DB.prepare("DELETE FROM users WHERE id = 'gone-1'").run()
    expect((await rowsFor("o-gone"))[0]?.actor_id).toBe("gone-1")
  })
})

describe("what goes into the log", () => {
  it("hides secrets at any depth, whatever their value", () => {
    const json = auditJson({
      name: "Sita",
      password: "hunter2",
      nested: {
        apiToken: "abc",
        keep: 1,
        list: [{ password_hash: "x", ok: true }],
      },
      session_cookie: "c",
    })
    expect(JSON.parse(json ?? "")).toEqual({
      name: "Sita",
      password: "[hidden]",
      nested: {
        apiToken: "[hidden]",
        keep: 1,
        list: [{ password_hash: "[hidden]", ok: true }],
      },
      session_cookie: "[hidden]",
    })
    expect(json).not.toContain("hunter2")
  })

  it("caps a huge value instead of storing it", () => {
    const json = auditJson({ text: "x".repeat(20_000) })
    expect(JSON.parse(json ?? "")).toMatchObject({ truncated: true })
    expect((json ?? "").length).toBeLessThan(100)
  })

  it("stores nothing for a missing side and the word null for null", () => {
    expect(auditJson(undefined)).toBeNull()
    expect(auditJson(null)).toBe("null")
  })
})

describe("the log is append-only", () => {
  it("refuses to change or delete a row", async () => {
    await env.DB.batch([
      auditStatement(
        env.DB,
        admin,
        { action: "x.y", entity: "thing", entityId: "keep-me" },
        { onlyIfChanged: false }
      ),
    ])
    await expect(
      env.DB.prepare(
        "UPDATE audit_log SET action = 'edited' WHERE entity_id = 'keep-me'"
      ).run()
    ).rejects.toThrow(/append-only/i)
    await expect(
      env.DB.prepare("DELETE FROM audit_log WHERE entity_id = 'keep-me'").run()
    ).rejects.toThrow(/append-only/i)
    expect(await rowsFor("keep-me")).toHaveLength(1)
  })
})
