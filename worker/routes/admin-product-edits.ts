import { Hono, type Context } from "hono"
import { z } from "zod"

import {
  BULK_MAX,
  LIMITS,
  MAX_STOCK,
  STOCK_REASONS,
  type AppliedEdit,
  type BulkEditApplied,
  type BulkEditItem,
  type BulkEditPreview,
  type Money,
  type RestoreResponse,
  type StockReason,
} from "../../shared/api"
import { auditStatement } from "../audit"
import type { UserEnv } from "../auth"
import { HttpError, parseBody } from "../http"
import { compute, sameMoney, type Ops } from "../product-edits"

// Price and stock edits (AD2-4): one product from the list, many at once with
// a preview, and Undo. Mounted under /api/admin, so the admin guard has run.
//
// Every write is guarded by the product's revision (updated_at) as it was
// read, so a change made in between is never overwritten. Each saved product
// leaves an audit row, and a stock change a stock_movements row, in the same
// batch as the write (and only if the write took effect).

export const adminProductEdits = new Hono<UserEnv>()

type Ctx = Context<UserEnv>
const ID = /^[A-Za-z0-9_-]{1,64}$/

const int = (min: number, max: number) => z.number().int().min(min).max(max)
const price = int(1, LIMITS.maxPrice)
const nonZero = (n: number) => n !== 0

const priceOp = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("set"), value: price }),
  z.object({
    mode: z.literal("add"),
    value: int(-LIMITS.maxPrice, LIMITS.maxPrice).refine(
      nonZero,
      "Enter an amount."
    ),
  }),
  z.object({
    mode: z.literal("percent"),
    value: int(-99, 1000).refine(nonZero, "Enter a percentage."),
  }),
])
const salePriceOp = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("set"), value: price }),
  z.object({ mode: z.literal("percentOff"), value: int(1, 99) }),
  z.object({ mode: z.literal("clear") }),
])
const stockOp = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("set"), value: int(0, MAX_STOCK) }),
  z.object({
    mode: z.literal("add"),
    value: int(-MAX_STOCK, MAX_STOCK).refine(nonZero, "Enter an amount."),
  }),
])
const reason = z.enum(STOCK_REASONS).default("correction")

const bulkSchema = z
  .object({
    ids: z
      .array(z.string().regex(ID))
      .min(1, "Choose at least one product.")
      .max(BULK_MAX, `Choose up to ${BULK_MAX} products at a time.`),
    price: priceOp.optional(),
    salePrice: salePriceOp.optional(),
    stock: stockOp.optional(),
    reason,
  })
  .refine((v) => v.price || v.salePrice || v.stock, "Choose what to change.")

export type Row = {
  id: string
  name: string
  sku: string
  price: number
  salePrice: number | null
  stock: number
  updatedAt: string
}

async function readRows(c: Ctx, ids: string[]) {
  const unique = [...new Set(ids)]
  const { results } = await c.env.DB.prepare(
    `SELECT id, name, sku, price, sale_price AS salePrice, stock, updated_at AS updatedAt
       FROM products WHERE id IN (${unique.map(() => "?").join(", ")})`
  )
    .bind(...unique)
    .all<Row>()
  // In the order the admin chose.
  const byId = new Map(results.map((r) => [r.id, r]))
  return {
    rows: unique.flatMap((id) => byId.get(id) ?? []),
    missing: unique.filter((id) => !byId.has(id)),
  }
}

const moneyOf = (r: Row): Money => ({
  price: r.price,
  salePrice: r.salePrice,
  stock: r.stock,
})

function plan(rows: Row[], ops: Ops) {
  return rows.map((row) => {
    const before = moneyOf(row)
    const { after, problems } = compute(before, ops)
    return {
      row,
      before,
      after,
      problems,
      same: problems.length === 0 && sameMoney(before, after),
    }
  })
}

/** Only what changed, for the audit row. */
function diff(before: Money, after: Money) {
  const b: Partial<Money> = {}
  const a: Partial<Money> = {}
  for (const key of ["price", "salePrice", "stock"] as const) {
    if (before[key] !== after[key]) {
      Object.assign(b, { [key]: before[key] })
      Object.assign(a, { [key]: after[key] })
    }
  }
  return { before: b, after: a }
}

export type Write = {
  row: Row
  before: Money
  after: Money
  action: string
  reason: StockReason
}

/** The statements that save one product: the guarded update, a stock
 *  movement when stock changed, and the audit row. Each of the last two
 *  writes only if the update before it took effect (SQLite changes()), so a
 *  product changed meanwhile leaves no record of a change that didn't happen.
 *  The update is always first. */
export function writeStatements(
  db: D1Database,
  actor: { id: string },
  w: Write,
  now: string
) {
  const statements = [
    db
      .prepare(
        `UPDATE products SET price = ?, sale_price = ?, stock = ?, updated_at = ?
          WHERE id = ? AND updated_at = ?`
      )
      .bind(
        w.after.price,
        w.after.salePrice,
        w.after.stock,
        now,
        w.row.id,
        w.row.updatedAt
      ),
  ]
  const delta = w.after.stock - w.before.stock
  if (delta !== 0) {
    statements.push(
      db
        .prepare(
          `INSERT INTO stock_movements (id, product_id, delta, stock_after, reason, actor_id)
           SELECT ?, ?, ?, ?, ?, ? WHERE changes() > 0`
        )
        .bind(
          crypto.randomUUID(),
          w.row.id,
          delta,
          w.after.stock,
          w.reason,
          actor.id
        )
    )
  }
  statements.push(
    auditStatement(db, actor, {
      action: w.action,
      entity: "product",
      entityId: w.row.id,
      ...diff(w.before, w.after),
    })
  )
  return statements
}

/** Writes each product if it is still at the revision that was read.
 *  Returns what was saved and what was skipped because it changed meanwhile. */
async function save(c: Ctx, writes: Write[], now: string) {
  const db = c.env.DB
  const actor = c.get("user")
  const statements: D1PreparedStatement[] = []
  const updateAt: number[] = []
  for (const w of writes) {
    updateAt.push(statements.length)
    statements.push(...writeStatements(db, actor, w, now))
  }
  const results = statements.length ? await db.batch(statements) : []
  const saved: Write[] = []
  const stale: Write[] = []
  writes.forEach((w, i) => {
    const changed = (results[updateAt[i] as number]?.meta.changes ?? 0) > 0
    ;(changed ? saved : stale).push(w)
  })
  return { saved, stale }
}

const STALE = "Changed by someone else while you were editing."

function toItem(p: ReturnType<typeof plan>[number]): BulkEditItem {
  return {
    id: p.row.id,
    name: p.row.name,
    sku: p.row.sku,
    before: p.before,
    after: p.after,
    problems: p.problems,
  }
}

// POST /api/admin/products/bulk-edit/preview: what would change, nothing saved.
adminProductEdits.post("/admin/products/bulk-edit/preview", async (c) => {
  const body = await parseBody(c.req.raw, bulkSchema)
  const { rows } = await readRows(c, body.ids)
  const planned = plan(rows, body)
  return c.json<BulkEditPreview>({
    items: planned.map(toItem),
    changing: planned.filter((p) => p.problems.length === 0 && !p.same).length,
    blocked: planned.filter((p) => p.problems.length > 0).length,
    unchanged: planned.filter((p) => p.same).length,
  })
})

// POST /api/admin/products/bulk-edit: saves the products that can change.
adminProductEdits.post("/admin/products/bulk-edit", async (c) => {
  const body = await parseBody(c.req.raw, bulkSchema)
  const { rows, missing } = await readRows(c, body.ids)
  const planned = plan(rows, body)
  const now = new Date().toISOString()
  const writes: Write[] = planned
    .filter((p) => p.problems.length === 0 && !p.same)
    .map((p) => ({ ...p, action: "product.edit", reason: body.reason }))
  const { saved, stale } = await save(c, writes, now)
  return c.json<BulkEditApplied>({
    applied: saved.map((w): AppliedEdit => ({
      id: w.row.id,
      name: w.row.name,
      before: w.before,
      after: w.after,
      updatedAt: now,
    })),
    skipped: [
      ...planned
        .filter((p) => p.problems.length > 0)
        .map((p) => ({
          id: p.row.id,
          name: p.row.name,
          reason: p.problems[0] as string,
        })),
      ...stale.map((w) => ({ id: w.row.id, name: w.row.name, reason: STALE })),
      ...missing.map((id) => ({
        id,
        name: id,
        reason: "That product no longer exists.",
      })),
    ],
    unchanged: planned.filter((p) => p.same).length,
  })
})

const quickSchema = z
  .object({
    price: price.optional(),
    salePrice: price.nullable().optional(),
    stock: int(0, MAX_STOCK).optional(),
    reason,
    updatedAt: z.string().min(1).max(40),
  })
  .refine(
    (v) =>
      v.price !== undefined ||
      v.salePrice !== undefined ||
      v.stock !== undefined,
    "Nothing to change."
  )

// PATCH /api/admin/products/:id
adminProductEdits.patch("/admin/products/:id", async (c) => {
  const id = c.req.param("id")
  if (!ID.test(id)) throw new HttpError(404, "That product doesn't exist.")
  const [{ rows }, body] = await Promise.all([
    readRows(c, [id]),
    parseBody(c.req.raw, quickSchema),
  ])
  const row = rows[0]
  if (!row) throw new HttpError(404, "That product doesn't exist.")
  if (row.updatedAt !== body.updatedAt) {
    throw new HttpError(
      409,
      "This product was changed by someone else. Reload and try again."
    )
  }
  const ops: Ops = {}
  if (body.price !== undefined) ops.price = { mode: "set", value: body.price }
  if (body.salePrice !== undefined) {
    ops.salePrice =
      body.salePrice === null
        ? { mode: "clear" }
        : { mode: "set", value: body.salePrice }
  }
  if (body.stock !== undefined) ops.stock = { mode: "set", value: body.stock }
  const [p] = plan([row], ops)
  if (!p) throw new HttpError(404, "That product doesn't exist.")
  if (p.problems.length > 0) throw new HttpError(400, p.problems[0] as string)
  if (p.same)
    return c.json<BulkEditApplied>({ applied: [], skipped: [], unchanged: 1 })

  const now = new Date().toISOString()
  const { saved } = await save(
    c,
    [{ ...p, action: "product.edit", reason: body.reason }],
    now
  )
  if (saved.length === 0) {
    throw new HttpError(
      409,
      "This product was changed by someone else. Reload and try again."
    )
  }
  return c.json<BulkEditApplied>({
    applied: [
      {
        id: row.id,
        name: row.name,
        before: p.before,
        after: p.after,
        updatedAt: now,
      },
    ],
    skipped: [],
    unchanged: 0,
  })
})

const restoreSchema = z.object({
  items: z
    .array(
      z
        .object({
          id: z.string().regex(ID),
          price,
          salePrice: int(0, LIMITS.maxPrice).nullable(),
          stock: int(0, MAX_STOCK),
          updatedAt: z.string().min(1).max(40),
        })
        .refine(
          (v) => v.salePrice === null || v.salePrice < v.price,
          "Check the discounted price."
        )
    )
    .min(1)
    .max(BULK_MAX),
})

// POST /api/admin/products/restore: Undo.
adminProductEdits.post("/admin/products/restore", async (c) => {
  const body = await parseBody(c.req.raw, restoreSchema)
  const { rows } = await readRows(
    c,
    body.items.map((i) => i.id)
  )
  const byId = new Map(rows.map((r) => [r.id, r]))
  const writes: Write[] = []
  for (const item of body.items) {
    const row = byId.get(item.id)
    if (!row || row.updatedAt !== item.updatedAt) continue
    const before = moneyOf(row)
    const after: Money = {
      price: item.price,
      salePrice: item.salePrice,
      stock: item.stock,
    }
    if (sameMoney(before, after)) continue
    writes.push({
      row,
      before,
      after,
      action: "product.restore",
      reason: "correction",
    })
  }
  const { saved } = await save(c, writes, new Date().toISOString())
  return c.json<RestoreResponse>({
    restored: saved.length,
    skipped: body.items.length - saved.length,
  })
})
