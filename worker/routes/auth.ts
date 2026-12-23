import { Hono } from "hono"
import { bodyLimit } from "hono/body-limit"
import { z } from "zod"

import {
  AUTH_LIMITS,
  type AuthResponse,
  type ChangePasswordRequest,
  type MeResponse,
  type Role,
} from "../../shared/api"
import { auditStatement } from "../audit"
import {
  endSession,
  readSessionToken,
  sessionUser,
  startSession,
} from "../auth"
import { finishLink } from "../google-link"
import { HttpError, parseBody, type AppEnv } from "../http"
import { hashPassword, hashToken, verifyPassword } from "../password"
import { claimAttempts, forgetAttempts, ipKey, tooMany } from "../rate-limit"

// Customer accounts: sign up, sign in, sign out and "who am I". Rules are in
// docs/SECURITY.md §1 and §3: PBKDF2 hashes, hashed session tokens, one
// message for a wrong email or a wrong password, and rate limits.

export const auth = new Hono<AppEnv>()

// These forms are a few hundred bytes. A huge body would cost memory and
// CPU before any rate limit counts it, so it is refused up front.
auth.use(
  "/auth/*",
  bodyLimit({
    maxSize: 4 * 1024,
    onError: () => {
      throw new HttpError(413, "That request is too large.")
    },
  })
)

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(
    z
      .email({ error: "Enter a valid email address." })
      .max(AUTH_LIMITS.emailMax, "That email address is too long.")
  )

const signupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter your name.")
    .max(
      AUTH_LIMITS.nameMax,
      `Use ${AUTH_LIMITS.nameMax} characters or fewer.`
    ),
  email,
  password: z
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

// Sign-in only checks the shape; whether the password is right is not a
// validation matter.
const loginSchema = z.object({
  email: z.string().trim().toLowerCase().max(AUTH_LIMITS.emailMax),
  password: z.string().min(1).max(AUTH_LIMITS.passwordMax),
})

const MISMATCH = "That email and password don't match."

auth.get("/auth/me", async (c) => {
  return c.json<MeResponse>({ user: await sessionUser(c) })
})

auth.post("/auth/signup", async (c) => {
  const db = c.env.DB
  const blocked = await claimAttempts(db, [[`signup:ip:${await ipKey(c)}`, 10]])
  if (blocked) {
    tooMany(
      "Too many sign-ups from here. Wait 15 minutes and try again.",
      blocked
    )
  }

  const body = await parseBody(c.req.raw, signupSchema)
  const taken = await db
    .prepare("SELECT 1 AS found FROM users WHERE email = ?")
    .bind(body.email)
    .first()
  const alreadyExists = new HttpError(
    409,
    "An account with that email already exists. Sign in instead."
  )
  if (taken) throw alreadyExists

  const id = crypto.randomUUID()
  const password = await hashPassword(body.password)
  try {
    await startSession(c, id, [
      db
        .prepare(
          `INSERT INTO users
             (id, email, name, password_hash, password_salt, password_iterations)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          body.email,
          body.name,
          password.hash,
          password.salt,
          password.iterations
        ),
    ])
  } catch (error) {
    // Two sign-ups with the same email at once: the second hits the UNIQUE
    // rule on users.email.
    if (error instanceof Error && /UNIQUE/i.test(error.message)) {
      throw alreadyExists
    }
    throw error
  }
  return c.json<AuthResponse>(
    {
      user: {
        id,
        name: body.name,
        email: body.email,
        role: "customer",
        mustChangePassword: false,
      },
    },
    201
  )
})

auth.post("/auth/login", async (c) => {
  const db = c.env.DB
  const body = await parseBody(c.req.raw, loginSchema)
  const emailKey = `login:email:${(await hashToken(body.email)).slice(0, 32)}`
  const addressKey = `login:ip:${await ipKey(c)}`
  const blocked = await claimAttempts(db, [
    [emailKey, 10],
    [addressKey, 20],
  ])
  if (blocked) {
    tooMany(
      "Too many sign-in attempts. Wait 15 minutes and try again.",
      blocked
    )
  }

  const user = await db
    .prepare(
      `SELECT id, name, email, role, must_change_password, disabled_at,
              temp_password_expires_at, password_hash, password_salt, password_iterations
         FROM users WHERE email = ?`
    )
    .bind(body.email)
    .first<{
      id: string
      name: string
      email: string
      role: Role
      must_change_password: number
      disabled_at: string | null
      temp_password_expires_at: string | null
      password_hash: string
      password_salt: string
      password_iterations: number
    }>()
  // Always does the same amount of work, whether or not the email exists.
  const matches = await verifyPassword(
    body.password,
    user
      ? {
          hash: user.password_hash,
          salt: user.password_salt,
          iterations: user.password_iterations,
        }
      : null
  )
  if (!user || !matches) throw new HttpError(401, MISMATCH)

  // The email's failed attempts are forgiven. The address's count is not
  // refunded: otherwise a script with its own account could sign in over and
  // over, creating a session each time, without ever being slowed down.
  await forgetAttempts(db, emailKey)
  // Only someone who knows the password learns these two things.
  if (user.disabled_at) {
    throw new HttpError(
      403,
      "This account is turned off. Ask an admin to turn it back on."
    )
  }
  if (
    user.temp_password_expires_at &&
    user.temp_password_expires_at <= new Date().toISOString()
  ) {
    throw new HttpError(
      403,
      "That temporary password has run out. Ask an admin for a new one."
    )
  }
  await startSession(c, user.id)
  // A Google account may be waiting for exactly this login (google-link.ts).
  const googleLinked = await finishLink(c, user)
  return c.json<AuthResponse>({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      mustChangePassword: user.must_change_password === 1,
    },
    ...(googleLinked ? { googleLinked } : {}),
  })
})

const changePasswordSchema = z.object({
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
}) satisfies z.ZodType<ChangePasswordRequest>

// Change your own password. Works with a temporary one too: it is how an
// invited admin gets past "Choose a new password first". The other sign-ins
// of this account end; this one stays (docs/SECURITY.md §1).
auth.post("/auth/password", async (c) => {
  const user = await sessionUser(c)
  if (!user) {
    throw new HttpError(401, "You're signed out. Sign in to continue.")
  }
  const db = c.env.DB
  const key = `password:user:${(await hashToken(user.id)).slice(0, 32)}`
  const blocked = await claimAttempts(db, [[key, 10]])
  if (blocked) {
    tooMany(
      "Too many password attempts. Wait 15 minutes and try again.",
      blocked
    )
  }
  // The body and the stored hash don't depend on each other: read both at once.
  const [body, stored] = await Promise.all([
    parseBody(c.req.raw, changePasswordSchema),
    db
      .prepare(
        "SELECT password_hash, password_salt, password_iterations FROM users WHERE id = ?"
      )
      .bind(user.id)
      .first<{
        password_hash: string
        password_salt: string
        password_iterations: number
      }>(),
  ])
  const matches = await verifyPassword(
    body.currentPassword,
    stored
      ? {
          hash: stored.password_hash,
          salt: stored.password_salt,
          iterations: stored.password_iterations,
        }
      : null
  )
  // Not a 401: the app sends a 401 to the sign-in page.
  if (!matches || !stored) {
    throw new HttpError(400, "That isn't your current password.")
  }
  if (body.newPassword === body.currentPassword) {
    throw new HttpError(
      400,
      "Choose a password that is different from the current one."
    )
  }

  const next = await hashPassword(body.newPassword)
  const current = readSessionToken(c)
  const [change] = await db.batch([
    // Only if the password is still the one we checked: an admin's reset
    // that landed meanwhile is not overwritten.
    db
      .prepare(
        `UPDATE users SET password_hash = ?, password_salt = ?, password_iterations = ?,
                must_change_password = 0, temp_password_expires_at = NULL
          WHERE id = ? AND password_hash = ?`
      )
      .bind(
        next.hash,
        next.salt,
        next.iterations,
        user.id,
        stored.password_hash
      ),
    // An admin's password change is part of the record. The password itself
    // never is.
    ...(user.role === "admin"
      ? [
          auditStatement(db, user, {
            action: "user.password.change",
            entity: "user",
            entityId: user.id,
          }),
        ]
      : []),
    db
      .prepare(
        "DELETE FROM sessions WHERE user_id = ? AND token_hash != ? AND changes() > 0"
      )
      .bind(user.id, current ? await hashToken(current) : ""),
  ])
  if (change.meta.changes === 0) {
    throw new HttpError(
      409,
      "Your password was just changed somewhere else. Reload and try again."
    )
  }
  await forgetAttempts(db, key)
  return c.json({ ok: true })
})

auth.post("/auth/logout", async (c) => {
  await endSession(c)
  return c.json({ ok: true })
})
