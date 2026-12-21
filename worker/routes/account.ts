import { Hono, type Context } from "hono"
import { bodyLimit } from "hono/body-limit"
import { z } from "zod"

import { AUTH_LIMITS, type AccountProfile } from "../../shared/api"
import { readSessionToken, sessionUser } from "../auth"
import { HttpError, parseBody, type AppEnv } from "../http"
import { hashPassword, hashToken, verifyPassword } from "../password"
import { claimAttempts, forgetAttempts, tooMany } from "../rate-limit"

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
  const body = await parseBody(c.req.raw, passwordSchema)

  const row = await db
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
    }>()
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
  const keep = await currentTokenHash(c)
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
