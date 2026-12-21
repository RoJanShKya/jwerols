import { Hono } from "hono"
import { bodyLimit } from "hono/body-limit"
import { z } from "zod"

import {
  AUTH_LIMITS,
  type AuthResponse,
  type MeResponse,
  type Role,
} from "../../shared/api"
import { endSession, sessionUser, startSession } from "../auth"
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
    { user: { id, name: body.name, email: body.email, role: "customer" } },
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
      `SELECT id, name, email, role, password_hash, password_salt, password_iterations
         FROM users WHERE email = ?`
    )
    .bind(body.email)
    .first<{
      id: string
      name: string
      email: string
      role: Role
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
  await startSession(c, user.id)
  // A Google account may be waiting for exactly this login (google-link.ts).
  const googleLinked = await finishLink(c, user)
  return c.json<AuthResponse>({
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
    ...(googleLinked ? { googleLinked } : {}),
  })
})

auth.post("/auth/logout", async (c) => {
  await endSession(c)
  return c.json({ ok: true })
})
