import { Hono } from "hono"
import { z } from "zod"

import { ROLES, type AuthResponse, type ConfigResponse } from "../../shared/api"
import { startSession } from "../auth"
import { HttpError, parseBody, type AppEnv } from "../http"
import { hashPassword, newSessionToken } from "../password"
import { claimAttempts, ipKey, tooMany } from "../rate-limit"

// One-click demo accounts, one per role (docs/WORKFLOW.md §9). They work only
// when DEMO_MODE is "true": locally and on a separate demo Worker. Anywhere
// else the route answers 404 as if it didn't exist (docs/SECURITY.md). The
// accounts have no password anyone knows, so they can't be signed in to
// any other way.

export const demo = new Hono<AppEnv>()

// Exactly "true", and never when the Worker says it is production: a stray
// DEMO_MODE there would otherwise hand out one-click admin sessions.
export const demoMode = (env: Env) =>
  env.ENVIRONMENT !== "production" &&
  (env.DEMO_MODE ?? "").trim().toLowerCase() === "true"

demo.get("/config", (c) =>
  c.json<ConfigResponse>({ demoMode: demoMode(c.env) })
)

const bodySchema = z.object({ role: z.enum(ROLES) })

demo.post("/auth/demo", async (c) => {
  if (!demoMode(c.env)) {
    throw new HttpError(404, "There's no API endpoint here.")
  }
  const db = c.env.DB
  const blocked = await claimAttempts(db, [[`demo:ip:${await ipKey(c)}`, 30]])
  if (blocked) tooMany("Too many demo sign-ins. Wait a few minutes.", blocked)
  const { role } = await parseBody(c.req.raw, bodySchema)

  const id = `demo-${role}`
  // A password nobody knows: random, hashed, thrown away.
  const password = await hashPassword(newSessionToken())
  await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO users
           (id, email, name, password_hash, password_salt, password_iterations)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        `${id}@demo.test`,
        role === "admin" ? "Demo admin" : "Demo customer",
        password.hash,
        password.salt,
        password.iterations
      ),
    // Always the right role and never turned off, even if someone changed it.
    db
      .prepare(
        `UPDATE users SET role = ?, disabled_at = NULL, must_change_password = 0,
                temp_password_expires_at = NULL
          WHERE id = ?`
      )
      .bind(role, id),
  ])
  const user = await db
    .prepare("SELECT id, name, email, role FROM users WHERE id = ?")
    .bind(id)
    .first<{
      id: string
      name: string
      email: string
      role: "admin" | "customer"
    }>()
  // Missing when someone signed up with the demo address first.
  if (!user) {
    throw new HttpError(
      503,
      "Couldn't start the demo account. Try again, or ask for the demo address to be freed."
    )
  }
  await startSession(c, id)
  return c.json<AuthResponse>({ user: { ...user, mustChangePassword: false } })
})
