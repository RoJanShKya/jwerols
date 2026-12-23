import { Hono, type Context } from "hono"
import { bodyLimit } from "hono/body-limit"
import { z } from "zod"

import {
  AUTH_LIMITS,
  WISHLIST_LIMIT,
  type AccountProfile,
  type ProductCard,
  type WishlistResponse,
} from "../../shared/api"
import { readSessionToken, sessionUser } from "../auth"
import { HttpError, parseBody, type AppEnv } from "../http"
import { hashPassword, hashToken, verifyPassword } from "../password"
import { claimAttempts, forgetAttempts, tooMany } from "../rate-limit"
import { CARD_FIELDS } from "./catalogue"

// The signed-in person's own account: what they see and change on /account.
// Every route works on the person the session cookie belongs to; an id is
// never taken from the request (docs/SECURITY.md).

export const account = new Hono<AppEnv>()

account.use(
  "/account/*",
  bodyLimit({
    maxSize: 4 * 1024,
    onError: () => {
      throw new HttpError(413, "That request is too large.")
    },
  })
)

async function requireUser(c: Context<AppEnv>) {
  const user = await sessionUser(c)
  if (!user) throw new HttpError(401, "Log in to see your account.")
  return user
}

async function readProfile(db: D1Database, id: string) {
  const row = await db
    .prepare(
      `SELECT u.id, u.name, u.email, u.created_at AS createdAt,
              EXISTS (SELECT 1 FROM oauth_identities o
                       WHERE o.user_id = u.id AND o.provider = 'google') AS google
         FROM users u WHERE u.id = ?`
    )
    .bind(id)
    .first<{
      id: string
      name: string
      email: string
      createdAt: string
      google: number
    }>()
  if (!row) throw new HttpError(401, "Log in to see your account.")
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    createdAt: row.createdAt,
    googleLinked: row.google === 1,
  } satisfies AccountProfile
}

const profileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter your name.")
    .max(
      AUTH_LIMITS.nameMax,
      `Use ${AUTH_LIMITS.nameMax} characters or fewer.`
    ),
})

account.get("/account/profile", async (c) => {
  const user = await requireUser(c)
  return c.json<AccountProfile>(await readProfile(c.env.DB, user.id))
})

account.patch("/account/profile", async (c) => {
  const user = await requireUser(c)
  const body = await parseBody(c.req.raw, profileSchema)
  await c.env.DB.prepare("UPDATE users SET name = ? WHERE id = ?")
    .bind(body.name, user.id)
    .run()
  return c.json<AccountProfile>(await readProfile(c.env.DB, user.id))
})

const passwordSchema = z.object({
  currentPassword: z
    .string()
    .min(1, "Enter your current password.")
    .max(AUTH_LIMITS.passwordMax),
  newPassword: z
    .string()
    .min(
      AUTH_LIMITS.passwordMin,
      `Use at least ${AUTH_LIMITS.passwordMin} characters.`
    )
    .max(
      AUTH_LIMITS.passwordMax,
      `Use ${AUTH_LIMITS.passwordMax} characters or fewer.`
    ),
})

// This browser's own session, so it can be kept when the others are ended.
async function currentTokenHash(c: Context<AppEnv>) {
  const token = readSessionToken(c)
  return token ? hashToken(token) : ""
}

account.post("/account/password", async (c) => {
  const user = await requireUser(c)
  const db = c.env.DB
  const key = `password:user:${user.id}`
  const blocked = await claimAttempts(db, [[key, 5]])
  if (blocked) {
    tooMany("Too many attempts. Wait 15 minutes and try again.", blocked)
  }

  // The request body, the stored password and this browser's own session do
  // not depend on each other, so they are read together. The attempt limit
  // above still runs first.
  const [body, row, keep] = await Promise.all([
    parseBody(c.req.raw, passwordSchema),
    db
      .prepare(
        `SELECT password_hash, password_salt, password_iterations,
                EXISTS (SELECT 1 FROM oauth_identities o WHERE o.user_id = users.id) AS google
           FROM users WHERE id = ?`
      )
      .bind(user.id)
      .first<{
        password_hash: string
        password_salt: string
        password_iterations: number
        google: number
      }>(),
    currentTokenHash(c),
  ])
  if (!row) throw new HttpError(401, "Log in to see your account.")
  // A Google account's stored password is a random one nobody knows, so there
  // is no "current password" to check.
  if (row.google === 1) {
    throw new HttpError(
      409,
      "This account is connected to Google, so its password can't be changed here yet."
    )
  }
  const matches = await verifyPassword(body.currentPassword, {
    hash: row.password_hash,
    salt: row.password_salt,
    iterations: row.password_iterations,
  })
  if (!matches) throw new HttpError(400, "That isn't your current password.")

  const next = await hashPassword(body.newPassword)
  // The new password and the end of every other session, together or not at
  // all.
  await db.batch([
    db
      .prepare(
        `UPDATE users SET password_hash = ?, password_salt = ?, password_iterations = ?
          WHERE id = ?`
      )
      .bind(next.hash, next.salt, next.iterations, user.id),
    db
      .prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?")
      .bind(user.id, keep),
  ])
  await forgetAttempts(db, key)
  return c.json({ ok: true })
})

account.post("/account/sessions/end-others", async (c) => {
  const user = await requireUser(c)
  const result = await c.env.DB.prepare(
    "DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?"
  )
    .bind(user.id, await currentTokenHash(c))
    .run()
  return c.json<{ ended: number }>({ ended: result.meta.changes ?? 0 })
})

// ---- Wishlist: the products this person saved. ----

const productId = z.object({
  productId: z.string().min(1, "Pick a product.").max(64, "Pick a product."),
})

account.get("/account/wishlist", async (c) => {
  const user = await requireUser(c)
  const list = await c.env.DB.prepare(
    `SELECT ${CARD_FIELDS}
       FROM wishlist_items w JOIN products p ON p.id = w.product_id
      WHERE w.user_id = ? AND p.status = 'active'
      ORDER BY w.created_at DESC, p.id`
  )
    .bind(user.id)
    .all()
  type Row = Omit<ProductCard, "inStock"> & { inStock: number }
  return c.json<WishlistResponse>({
    products: (list.results as Row[]).map((row): ProductCard => ({
      ...row,
      inStock: row.inStock === 1,
    })),
  })
})

// Saving the same product twice is fine: it stays saved once.
account.post("/account/wishlist", async (c) => {
  const user = await requireUser(c)
  const db = c.env.DB
  const { productId: id } = await parseBody(c.req.raw, productId)
  const product = await db
    .prepare(
      "SELECT 1 AS found FROM products WHERE id = ? AND status = 'active'"
    )
    .bind(id)
    .first()
  if (!product) throw new HttpError(404, "That product isn't available.")

  const kept = await db
    .prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN product_id = ? THEN 1 ELSE 0 END) AS already
         FROM wishlist_items WHERE user_id = ?`
    )
    .bind(id, user.id)
    .first<{ total: number; already: number | null }>()
  if (!kept?.already && (kept?.total ?? 0) >= WISHLIST_LIMIT) {
    throw new HttpError(
      409,
      `Your wishlist is full (${WISHLIST_LIMIT} items). Remove one to save another.`
    )
  }
  await db
    .prepare(
      "INSERT OR IGNORE INTO wishlist_items (user_id, product_id) VALUES (?, ?)"
    )
    .bind(user.id, id)
    .run()
  return c.json({ ok: true }, 201)
})

// Removing something that isn't saved is fine too.
account.delete("/account/wishlist/:productId", async (c) => {
  const user = await requireUser(c)
  const parsed = productId.safeParse({ productId: c.req.param("productId") })
  if (!parsed.success) throw new HttpError(404, "That product isn't saved.")
  await c.env.DB.prepare(
    "DELETE FROM wishlist_items WHERE user_id = ? AND product_id = ?"
  )
    .bind(user.id, parsed.data.productId)
    .run()
  return c.json({ ok: true })
})
