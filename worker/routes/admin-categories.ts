import { Hono, type Context } from "hono"
import { z } from "zod"

import {
  CATEGORY_NAME_MAX,
  type AdminCategoriesResponse,
  type AdminCategory,
} from "../../shared/api"
import { auditStatement } from "../audit"
import type { UserEnv } from "../auth"
import { HttpError, parseBody } from "../http"

// The category tree editor's API (AD2-5): add, rename, move, hide, reorder and
// remove categories. Mounted under /api/admin, so the admin guard has run.
//
// The tree is two levels deep: a root, or a category directly under a root.
// A category's web address (its slug, also its id) never changes, so links to
// /shop/:slug keep working. Each rule that could be raced (depth, a parent
// that exists) is also written into the SQL of the change itself.

export const adminCategories = new Hono<UserEnv>()

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const ID = /^[a-z0-9-]{1,60}$/
const NOT_FOUND = "That category doesn't exist."
const BAD_PARENT =
  "Pick a main category as the parent. Categories only go two levels deep."
const HAS_CHILDREN =
  "This category has subcategories, so it can't go under another one. Move or remove them first."

type Ctx = Context<UserEnv>

const name = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(CATEGORY_NAME_MAX, `Use at most ${CATEGORY_NAME_MAX} characters.`)
const slug = z
  .string()
  .trim()
  .toLowerCase()
  .max(60)
  .regex(SLUG, "Use lower-case letters, numbers and single dashes.")
const parent = z.string().regex(ID).nullable()

/** "Gold & Silver Rings" -> "gold-silver-rings". */
export function slugFor(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "")
}

async function listAll(c: Ctx, status: 200 | 201 = 200) {
  const { results } = await c.env.DB.prepare(
    `SELECT c.id, c.slug, c.name, c.parent_id AS parentId,
            c.hidden_at IS NOT NULL AS hidden,
            (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS productCount,
            (SELECT COUNT(*) FROM categories k WHERE k.parent_id = c.id) AS childCount
       FROM categories c
      ORDER BY c.sort_order, c.name COLLATE NOCASE`
  ).all<Omit<AdminCategory, "hidden"> & { hidden: number }>()
  const all = results.map((row) => ({ ...row, hidden: row.hidden === 1 }))
  // Menu order: each root, then its children.
  const roots = all.filter((row) => row.parentId === null)
  const ordered = roots.flatMap((root) => [
    root,
    ...all.filter((row) => row.parentId === root.id),
  ])
  return c.json<AdminCategoriesResponse>({ categories: ordered }, status)
}

adminCategories.get("/admin/categories", (c) => listAll(c))

async function row(c: Ctx, id: string) {
  if (!ID.test(id)) throw new HttpError(404, NOT_FOUND)
  const found = await c.env.DB.prepare(
    `SELECT id, slug, name, parent_id AS parentId, hidden_at AS hiddenAt, sort_order AS sortOrder
       FROM categories WHERE id = ?`
  )
    .bind(id)
    .first<{
      id: string
      slug: string
      name: string
      parentId: string | null
      hiddenAt: string | null
      sortOrder: number
    }>()
  if (!found) throw new HttpError(404, NOT_FOUND)
  return found
}

// A name may be used once among the categories under the same parent.
async function nameTaken(
  c: Ctx,
  text: string,
  parentId: string | null,
  exceptId: string | null
) {
  const hit = await c.env.DB.prepare(
    `SELECT 1 AS found FROM categories
      WHERE name = ? COLLATE NOCASE AND parent_id IS ? AND id IS NOT ?`
  )
    .bind(text, parentId, exceptId)
    .first()
  return hit !== null
}

// SQL: the new parent (placeholder `p`, may be NULL) is a root, and is not
// the category itself. Checked again inside the write.
const PARENT_OK = (p: string, self: string) =>
  `(${p} IS NULL OR EXISTS (SELECT 1 FROM categories r
      WHERE r.id = ${p} AND r.parent_id IS NULL AND r.id != ${self}))`

const createSchema = z.object({
  name,
  slug: slug.optional(),
  parentId: parent,
})

// POST /api/admin/categories
adminCategories.post("/admin/categories", async (c) => {
  const body = await parseBody(c.req.raw, createSchema)
  const db = c.env.DB
  const id = body.slug ?? slugFor(body.name)
  if (!id || !SLUG.test(id)) {
    throw new HttpError(400, "Check the web address: use letters and numbers.")
  }
  if (body.parentId !== null) {
    const p = await row(c, body.parentId)
    if (p.parentId !== null) throw new HttpError(400, BAD_PARENT)
  }
  if (await nameTaken(c, body.name, body.parentId, null)) {
    throw new HttpError(409, "There is already a category with that name here.")
  }
  const taken = await db
    .prepare("SELECT 1 AS found FROM categories WHERE id = ? OR slug = ?")
    .bind(id, id)
    .first()
  if (taken) {
    throw new HttpError(
      409,
      `The web address "${id}" is already used. Choose another.`
    )
  }
  const [created] = await db
    .batch([
      // Last among its siblings. The parent must still be a root.
      db
        .prepare(
          `INSERT INTO categories (id, slug, name, parent_id, sort_order)
         SELECT ?1, ?1, ?2, ?3,
                COALESCE((SELECT MAX(sort_order) FROM categories WHERE parent_id IS ?3), 0) + 1
          WHERE ${PARENT_OK("?3", "?1")}`
        )
        .bind(id, body.name, body.parentId),
      auditStatement(db, c.get("user"), {
        action: "category.create",
        entity: "category",
        entityId: id,
        after: { name: body.name, parentId: body.parentId },
      }),
    ])
    .catch((err: unknown) => {
      // Two admins creating the same name or address at once.
      if (String(err).includes("UNIQUE")) {
        throw new HttpError(409, "That name or web address was just taken.")
      }
      throw err
    })
  if (!created || created.meta.changes === 0) {
    throw new HttpError(409, BAD_PARENT)
  }
  return listAll(c, 201)
})

const updateSchema = z
  .object({
    name: name.optional(),
    parentId: parent.optional(),
    hidden: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Nothing to change.")

// PATCH /api/admin/categories/:id
adminCategories.patch("/admin/categories/:id", async (c) => {
  // The category and the body don't depend on each other: read both at once.
  const [current, body] = await Promise.all([
    row(c, c.req.param("id")),
    parseBody(c.req.raw, updateSchema),
  ])
  const db = c.env.DB

  const nextName = body.name ?? current.name
  const nextParent =
    body.parentId === undefined ? current.parentId : body.parentId
  const moving = nextParent !== current.parentId
  if (moving && nextParent !== null) {
    const p = await row(c, nextParent)
    if (p.parentId !== null || p.id === current.id) {
      throw new HttpError(400, BAD_PARENT)
    }
    const kids = await db
      .prepare("SELECT 1 AS found FROM categories WHERE parent_id = ?")
      .bind(current.id)
      .first()
    if (kids) throw new HttpError(409, HAS_CHILDREN)
  }
  if (
    (body.name !== undefined || moving) &&
    (await nameTaken(c, nextName, nextParent, current.id))
  ) {
    throw new HttpError(409, "There is already a category with that name here.")
  }

  const hiddenAt =
    body.hidden === undefined
      ? current.hiddenAt
      : body.hidden
        ? (current.hiddenAt ?? new Date().toISOString())
        : null
  const before = {
    name: current.name,
    parentId: current.parentId,
    hidden: current.hiddenAt !== null,
  }
  const after = {
    name: nextName,
    parentId: nextParent,
    hidden: hiddenAt !== null,
  }
  // Nothing differs: no write and no audit row.
  if (
    before.name === after.name &&
    before.parentId === after.parentId &&
    before.hidden === after.hidden
  ) {
    return listAll(c)
  }
  const [update] = await db.batch([
    db
      .prepare(
        `UPDATE categories
            SET name = ?2, hidden_at = ?4,
                parent_id = ?3,
                sort_order = CASE WHEN parent_id IS ?3 THEN sort_order
                  ELSE COALESCE((SELECT MAX(sort_order) FROM categories WHERE parent_id IS ?3), 0) + 1 END
          WHERE id = ?1
            AND name = ?5 AND parent_id IS ?6 AND hidden_at IS ?7
            AND ${PARENT_OK("?3", "?1")}
            AND (parent_id IS ?3 OR ?3 IS NULL
                 OR NOT EXISTS (SELECT 1 FROM categories k WHERE k.parent_id = ?1))`
      )
      .bind(
        current.id,
        nextName,
        nextParent,
        hiddenAt,
        current.name,
        current.parentId,
        current.hiddenAt
      ),
    auditStatement(db, c.get("user"), {
      action: "category.update",
      entity: "category",
      entityId: current.id,
      before,
      after,
    }),
  ])
  if (!update || update.meta.changes === 0) {
    throw new HttpError(409, "That category changed. Reload and try again.")
  }
  return listAll(c)
})

const orderSchema = z.object({
  parentId: parent,
  ids: z.array(z.string().regex(ID)).min(1).max(200),
})

// PUT /api/admin/categories/order
adminCategories.put("/admin/categories/order", async (c) => {
  const body = await parseBody(c.req.raw, orderSchema)
  const db = c.env.DB
  const { results } = await db
    .prepare(
      "SELECT id FROM categories WHERE parent_id IS ? ORDER BY sort_order, name COLLATE NOCASE"
    )
    .bind(body.parentId)
    .all<{ id: string }>()
  const now = results.map((r) => r.id)
  const nowSet = new Set(now)
  const same =
    body.ids.length === now.length &&
    new Set(body.ids).size === body.ids.length &&
    body.ids.every((id) => nowSet.has(id))
  if (!same) {
    throw new HttpError(409, "The list changed. Reload and try again.")
  }
  const unchanged = body.ids.every((id, i) => id === now[i])
  if (!unchanged) {
    await db.batch([
      ...body.ids.map((id, i) =>
        db
          .prepare(
            "UPDATE categories SET sort_order = ? WHERE id = ? AND parent_id IS ?"
          )
          .bind(i + 1, id, body.parentId)
      ),
      auditStatement(
        db,
        c.get("user"),
        {
          action: "category.reorder",
          entity: "category",
          entityId: body.parentId ?? "(top level)",
          before: { order: now },
          after: { order: body.ids },
        },
        { onlyIfChanged: false }
      ),
    ])
  }
  return listAll(c)
})

// DELETE /api/admin/categories/:id: only an empty category.
adminCategories.delete("/admin/categories/:id", async (c) => {
  const current = await row(c, c.req.param("id"))
  const db = c.env.DB
  const [removed] = await db.batch([
    db
      .prepare(
        `DELETE FROM categories
          WHERE id = ?1
            AND NOT EXISTS (SELECT 1 FROM products WHERE category_id = ?1)
            AND NOT EXISTS (SELECT 1 FROM categories WHERE parent_id = ?1)`
      )
      .bind(current.id),
    auditStatement(db, c.get("user"), {
      action: "category.delete",
      entity: "category",
      entityId: current.id,
      before: { name: current.name, parentId: current.parentId },
    }),
  ])
  if (!removed || removed.meta.changes === 0) {
    throw new HttpError(
      409,
      "This category still has products or subcategories. Move them first."
    )
  }
  return listAll(c)
})
