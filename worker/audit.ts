import type { AuthUser } from "../shared/api"

// The audit log (docs/SECURITY.md §4): every admin change leaves one row.
//
// Use it inside the same db.batch as the change, directly after the write it
// describes, so the change and its record are saved together or not at all:
//
//   await db.batch([
//     db.prepare("UPDATE products SET price = ? WHERE id = ? AND revision = ?")
//       .bind(price, id, revision),
//     auditStatement(db, c.get("user"), {
//       action: "product.update",
//       entity: "product",
//       entityId: id,
//       before: { price: old.price },
//       after: { price },
//     }),
//   ])
//
// The actor comes from the signed-in user (never the request body) and the
// time is stamped by the database.

export type AuditEntry = {
  /** What happened, in lower-case words: "product.update". */
  action: string
  /** The kind of record: "product". */
  entity: string
  entityId: string
  /** Only the fields that changed, as they were. Never a secret. */
  before?: unknown
  /** Only the fields that changed, as they are now. */
  after?: unknown
}

/** The actor of the app's own jobs (cron, scripts). */
export const SYSTEM_ACTOR = { id: "system" } as const

// Each side of a row is capped, so one huge edit can't bloat the log.
const MAX_JSON = 8 * 1024
// Field names that must never reach the log, whatever their value.
const SECRET_KEY = /pass(word)?|token|secret|hash|salt|cookie|authorization/i

function redact(value: unknown, depth = 0): unknown {
  if (value === null || typeof value !== "object") return value
  if (depth > 6) return "[too deep]"
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1))
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => [
      key,
      SECRET_KEY.test(key) ? "[hidden]" : redact(v, depth + 1),
    ])
  )
}

/** JSON for one side of a row: secrets hidden, size capped, null if absent. */
export function auditJson(value: unknown): string | null {
  if (value === undefined) return null
  const json = JSON.stringify(redact(value)) ?? "null"
  return json.length <= MAX_JSON
    ? json
    : JSON.stringify({ truncated: true, size: json.length })
}

/** The statement that writes one audit row. Put it in the same `db.batch` as
 *  the change, right after the write it describes.
 *
 *  `onlyIfChanged` (the default) writes the row only when the statement
 *  before it changed something (SQLite's `changes()`), so a guarded write
 *  that matched nothing (a stale revision, a missing id) leaves no record of
 *  a change that never happened. Pass false when it follows no write. */
export function auditStatement(
  db: D1Database,
  actor: Pick<AuthUser, "id">,
  entry: AuditEntry,
  { onlyIfChanged = true }: { onlyIfChanged?: boolean } = {}
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO audit_log (id, actor_id, action, entity, entity_id, before_json, after_json)
       SELECT ?, ?, ?, ?, ?, ?, ?
       ${onlyIfChanged ? "WHERE changes() > 0" : ""}`
    )
    .bind(
      crypto.randomUUID(),
      actor.id,
      entry.action,
      entry.entity,
      entry.entityId,
      auditJson(entry.before),
      auditJson(entry.after)
    )
}
