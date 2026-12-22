import { Hono, type Context } from "hono"
import { bodyLimit } from "hono/body-limit"
import { z } from "zod"

import {
  IMPORT_COLUMNS,
  IMPORT_MAX_CHARS,
  type ImportApplied,
  type ImportPreview,
} from "../../shared/api"
import { auditStatement } from "../audit"
import type { UserEnv } from "../auth"
import { toCsv } from "../csv"
import { HttpError, parseBody } from "../http"
import {
  planImport,
  skusIn,
  type Existing,
  type Lookups,
  type Plan,
} from "../product-import"
import { writeStatements } from "./admin-product-edits"

// CSV export and import of products (AD2-7). Mounted under /api/admin, so
// the admin guard has run. Rules for an import: docs/design/admin-dashboard-roadmap.md
// (AD-C8). The preview saves nothing; the import saves only a file with no
// problems, all at once.

export const adminProductImport = new Hono<UserEnv>()

type Ctx = Context<UserEnv>

// D1 allows 100 bound values per query.
const CHUNK = 50
async function inChunks<T>(
  values: string[],
  read: (chunk: string[]) => Promise<T[]>
) {
  const out: T[] = []
  for (let i = 0; i < values.length; i += CHUNK) {
    out.push(...(await read(values.slice(i, i + CHUNK))))
  }
  return out
}

async function lookups(c: Ctx, csv: string): Promise<Lookups> {
  const db = c.env.DB
  const skus = skusIn(csv)
  const [cats, existing] = await Promise.all([
    db
      .prepare("SELECT id, name FROM categories")
      .all<{ id: string; name: string }>(),
    inChunks(
      skus,
      async (chunk) =>
        (
          await db
            .prepare(
              `SELECT id, sku, name, price, sale_price AS salePrice, stock,
                    updated_at AS updatedAt
               FROM products WHERE UPPER(sku) IN (${chunk.map(() => "?").join(", ")})`
            )
            .bind(...chunk)
            .all<Existing>()
        ).results
    ),
  ])
  // Slugs a new product's name might collide with.
  const slugs = new Set(
    (
      await db.prepare("SELECT slug FROM products").all<{ slug: string }>()
    ).results.map((r) => r.slug)
  )
  const categories = new Map<string, string>()
  for (const cat of cats.results) {
    categories.set(cat.name.toLowerCase(), cat.id)
    categories.set(cat.id.toLowerCase(), cat.id)
  }
  return {
    bySku: new Map(existing.map((p) => [p.sku.toUpperCase(), p])),
    categories,
    slugs,
  }
}

const body = z.object({ csv: z.string().min(1).max(IMPORT_MAX_CHARS) })
const limit = bodyLimit({
  maxSize: IMPORT_MAX_CHARS * 4,
  onError: () => {
    throw new HttpError(413, "That file is too large to import.")
  },
})

function preview(plan: Plan): ImportPreview {
  const count = (f: (r: Plan["rows"][number]) => boolean) =>
    plan.rows.filter(f).length
  const clean = (r: Plan["rows"][number]) => r.problems.length === 0
  return {
    rows: plan.rows.map((r) => ({
      line: r.line,
      sku: r.sku,
      name: r.name,
      action: r.action,
      summary: r.summary,
      problems: r.problems,
    })),
    creating: count((r) => clean(r) && r.action === "create"),
    updating: count((r) => clean(r) && r.action === "update"),
    unchanged: count((r) => clean(r) && r.action === "same"),
    blocked: count((r) => !clean(r)),
    fileProblems: plan.fileProblems,
  }
}

// GET /api/admin/products/export
adminProductImport.get("/admin/products/export", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT p.sku, p.name, COALESCE(k.name, '') AS category, p.price,
            p.sale_price AS salePrice, p.stock, p.material, p.color,
            p.description, p.status
       FROM products p LEFT JOIN categories k ON k.id = p.category_id
      ORDER BY p.sku`
  ).all<{
    sku: string
    name: string
    category: string
    price: number
    salePrice: number | null
    stock: number
    material: string | null
    color: string | null
    description: string
    status: string
  }>()
  const csv = toCsv([
    [...IMPORT_COLUMNS, "status"],
    ...results.map((p) => [
      p.sku,
      p.name,
      p.category,
      p.price,
      p.salePrice,
      p.stock,
      p.material,
      p.color,
      p.description,
      p.status,
    ]),
  ])
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="products-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "private, no-store",
    },
  })
})

// POST /api/admin/products/import/preview
adminProductImport.post("/admin/products/import/preview", limit, async (c) => {
  const { csv } = await parseBody(c.req.raw, body)
  return c.json<ImportPreview>(preview(planImport(csv, await lookups(c, csv))))
})

// POST /api/admin/products/import
adminProductImport.post("/admin/products/import", limit, async (c) => {
  const { csv } = await parseBody(c.req.raw, body)
  const plan = planImport(csv, await lookups(c, csv))
  const shown = preview(plan)
  if (shown.fileProblems.length > 0 || shown.blocked > 0) {
    throw new HttpError(
      409,
      "Fix the problems in the file first. Nothing was imported."
    )
  }
  const db = c.env.DB
  const actor = c.get("user")
  const now = new Date().toISOString()
  const statements: D1PreparedStatement[] = []
  const updateAt: number[] = []

  for (const row of plan.rows) {
    if (row.create) {
      const p = row.create
      statements.push(
        db
          .prepare(
            `INSERT INTO products (id, slug, sku, name, description, category_id,
               price, sale_price, material, color, stock, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`
          )
          .bind(
            p.id,
            p.slug,
            p.sku,
            p.name,
            p.description,
            p.categoryId,
            p.price,
            p.salePrice,
            p.material,
            p.color,
            p.stock,
            now,
            now
          ),
        auditStatement(db, actor, {
          action: "product.import",
          entity: "product",
          entityId: p.id,
          after: {
            sku: p.sku,
            name: p.name,
            price: p.price,
            stock: p.stock,
            status: "draft",
          },
        })
      )
      if (p.stock > 0) {
        statements.push(
          db
            .prepare(
              `INSERT INTO stock_movements (id, product_id, delta, stock_after, reason, actor_id)
               SELECT ?, ?, ?, ?, 'received', ? WHERE changes() > 0`
            )
            .bind(crypto.randomUUID(), p.id, p.stock, p.stock, actor.id)
        )
      }
    } else if (row.update) {
      const { existing, after } = row.update
      updateAt.push(statements.length)
      statements.push(
        ...writeStatements(
          db,
          actor,
          {
            row: existing,
            before: {
              price: existing.price,
              salePrice: existing.salePrice,
              stock: existing.stock,
            },
            after,
            action: "product.import",
            reason: "correction",
          },
          now
        )
      )
    }
  }

  let results: D1Result[] = []
  try {
    results = statements.length ? await db.batch(statements) : []
  } catch (error) {
    // A SKU or address taken by someone else a moment ago: the batch is one
    // transaction, so nothing was saved.
    if (String(error).includes("UNIQUE")) {
      throw new HttpError(
        409,
        "A product was added while you imported. Nothing was saved; try again."
      )
    }
    throw error
  }
  const skipped = updateAt.filter(
    (i) => (results[i]?.meta.changes ?? 0) === 0
  ).length
  return c.json<ImportApplied>({
    created: shown.creating,
    updated: shown.updating - skipped,
    skipped,
  })
})
