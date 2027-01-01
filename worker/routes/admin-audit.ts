import { Hono } from "hono"
import { z } from "zod"

import { describeAudit } from "../../shared/audit"
import {
  AUDIT_ENTITIES,
  AUDIT_EXPORT_MAX,
  AUDIT_PAGE_SIZE,
  LIMITS,
  type AuditExportResponse,
  type AuditFilters,
  type AuditListResponse,
  type AuditPerson,
  type AuditRow,
  type Role,
} from "../../shared/api"
import { auditStatement } from "../audit"
import { requireRecentAuth, type UserEnv } from "../auth"
import { toCsv } from "../csv"
import { parseBody, parseQuery } from "../http"

// The activity log (AD6-4): read it with filters, and export it as CSV.
// Mounted under /api/admin, so the admin guard has already run. The log is
// append-only (migration 0007); nothing here writes to it except the record
// that an export happened.

export const adminAudit = new Hono<UserEnv>()

const ID = /^[A-Za-z0-9_-]{1,64}$/
const ACTION = /^[a-z][a-z._]{0,63}$/

const filterFields = {
  who: z.string().regex(ID, "Use a person's id, system or admins.").optional(),
  entity: z.enum(AUDIT_ENTITIES).optional(),
  entityId: z.string().regex(ID, "Use a record id.").optional(),
  action: z.string().regex(ACTION, "Use an action name.").optional(),
  from: z.iso.datetime("Use an ISO date and time.").optional(),
  to: z.iso.datetime("Use an ISO date and time.").optional(),
}
const filterSchema = z.object(filterFields) satisfies z.ZodType<AuditFilters>

const listQuery = z.object({
  ...filterFields,
  page: z
    .string()
    .regex(/^\d+$/, "Use a whole number.")
    .transform(Number)
    .pipe(z.number().int().min(1).max(LIMITS.maxPage))
    .default(1),
})

// The record's name today, whatever kind it is. Fixed SQL: `entity` only
// picks a branch, it is never written into the query.
const ENTITY_NAME = `CASE a.entity
  WHEN 'product' THEN (SELECT name FROM products WHERE id = a.entity_id)
  WHEN 'category' THEN (SELECT name FROM categories WHERE id = a.entity_id)
  WHEN 'user' THEN (SELECT COALESCE(NULLIF(name, ''), email) FROM users WHERE id = a.entity_id)
END`

function where(f: AuditFilters) {
  const parts: string[] = []
  const params: unknown[] = []
  if (f.who === "admins") {
    parts.push("a.actor_id IN (SELECT id FROM users WHERE role = 'admin')")
  } else if (f.who) {
    parts.push("a.actor_id = ?")
    params.push(f.who)
  }
  if (f.entity) {
    parts.push("a.entity = ?")
    params.push(f.entity)
  }
  if (f.entityId) {
    parts.push("a.entity_id = ?")
    params.push(f.entityId)
  }
  if (f.action) {
    parts.push("a.action = ?")
    params.push(f.action)
  }
  // `at` is stored as an ISO string, so text order is time order.
  if (f.from) {
    parts.push("a.at >= ?")
    params.push(new Date(f.from).toISOString())
  }
  if (f.to) {
    parts.push("a.at < ?")
    params.push(new Date(f.to).toISOString())
  }
  return { sql: parts.length ? parts.join(" AND ") : "1 = 1", params }
}

type Raw = {
  id: string
  at: string
  actorId: string
  actorName: string | null
  actorEmail: string | null
  actorRole: Role | null
  action: string
  entity: string
  entityId: string
  entityName: string | null
  beforeJson: string | null
  afterJson: string | null
}

const SELECT = `SELECT a.id, a.at, a.actor_id AS actorId,
        u.name AS actorName, u.email AS actorEmail, u.role AS actorRole,
        a.action, a.entity, a.entity_id AS entityId, ${ENTITY_NAME} AS entityName,
        a.before_json AS beforeJson, a.after_json AS afterJson
   FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id`

function parseJson(text: string | null): unknown {
  if (text === null) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}

function toRow(r: Raw): AuditRow {
  return {
    id: r.id,
    at: r.at,
    actorId: r.actorId,
    actor:
      r.actorEmail !== null && r.actorRole !== null
        ? {
            id: r.actorId,
            name: r.actorName ?? "",
            email: r.actorEmail,
            role: r.actorRole,
          }
        : null,
    action: r.action,
    entity: r.entity,
    entityId: r.entityId,
    entityName: r.entityName,
    before: parseJson(r.beforeJson),
    after: parseJson(r.afterJson),
  }
}

// GET /api/admin/audit
adminAudit.get("/admin/audit", async (c) => {
  const q = parseQuery(c.req.query(), listQuery)
  const db = c.env.DB
  const w = where(q)
  const [list, total, people] = await db.batch([
    db
      .prepare(
        `${SELECT} WHERE ${w.sql} ORDER BY a.at DESC, a.id DESC LIMIT ? OFFSET ?`
      )
      .bind(...w.params, AUDIT_PAGE_SIZE, (q.page - 1) * AUDIT_PAGE_SIZE),
    db
      .prepare(`SELECT COUNT(*) AS n FROM audit_log a WHERE ${w.sql}`)
      .bind(...w.params),
    db.prepare(
      `SELECT u.id, u.name, u.email, u.role FROM users u
        WHERE u.id IN (SELECT DISTINCT actor_id FROM audit_log)
        ORDER BY u.name COLLATE NOCASE, u.email`
    ),
  ])
  return c.json<AuditListResponse>({
    entries: ((list?.results ?? []) as Raw[]).map(toRow),
    total: (total?.results[0] as { n: number } | undefined)?.n ?? 0,
    page: q.page,
    pageSize: AUDIT_PAGE_SIZE,
    people: (people?.results ?? []) as AuditPerson[],
  })
})

// POST /api/admin/audit/export: the rows the filters match, newest first, as
// CSV. It holds names, emails and record details, so it needs the password
// again (like other risky actions) and leaves its own row in the log.
adminAudit.post("/admin/audit/export", requireRecentAuth, async (c) => {
  const filters = await parseBody(c.req.raw, filterSchema)
  const db = c.env.DB
  const w = where(filters)
  const [list, total] = await db.batch([
    db
      .prepare(`${SELECT} WHERE ${w.sql} ORDER BY a.at DESC, a.id DESC LIMIT ?`)
      .bind(...w.params, AUDIT_EXPORT_MAX),
    db
      .prepare(`SELECT COUNT(*) AS n FROM audit_log a WHERE ${w.sql}`)
      .bind(...w.params),
  ])
  const rows = ((list?.results ?? []) as Raw[]).map(toRow)
  const matched = (total?.results[0] as { n: number } | undefined)?.n ?? 0

  const csv = toCsv([
    [
      "time",
      "who",
      "who_email",
      "action",
      "summary",
      "record_type",
      "record_id",
      "record_name",
      "before",
      "after",
    ],
    ...rows.map((r) => [
      r.at,
      r.actor?.name ?? (r.actorId === "system" ? "System" : "Deleted account"),
      r.actor?.email ?? null,
      r.action,
      describeAudit(r),
      r.entity,
      r.entityId,
      r.entityName,
      r.before === null ? null : JSON.stringify(r.before),
      r.after === null ? null : JSON.stringify(r.after),
    ]),
  ])

  // Written after the read, so the export never contains its own record.
  await auditStatement(
    db,
    c.get("user"),
    {
      action: "audit.export",
      entity: "audit",
      entityId: "export",
      after: { filters, rows: rows.length },
    },
    { onlyIfChanged: false }
  ).run()

  return c.json<AuditExportResponse>({
    filename: `activity-${new Date().toISOString().slice(0, 10)}.csv`,
    csv,
    rows: rows.length,
    capped: matched > rows.length,
  })
})
