import { Hono } from "hono"
import { bodyLimit } from "hono/body-limit"
import { z } from "zod"

import {
  AUTH_LIMITS,
  REAUTH_MINUTES,
  type AdminMeResponse,
  type ReauthRequest,
  type ReauthResponse,
} from "../../shared/api"
import { readSessionToken, requireRole, type UserEnv } from "../auth"
import { HttpError, parseBody } from "../http"
import { hashToken, verifyPassword } from "../password"
import { claimAttempts, forgetAttempts, tooMany } from "../rate-limit"
import { adminAudit } from "./admin-audit"
import { adminCategories } from "./admin-categories"
import { adminProductEdits } from "./admin-product-edits"
import { adminProductEditor } from "./admin-product-editor"
import { adminProductImages } from "./admin-product-images"
import { adminProductImport } from "./admin-product-import"
import { adminProducts } from "./admin-products"
import { adminUsers } from "./admin-users"

// The admin dashboard's API. Everything under /api/admin/* needs an admin:
// the guard below runs first for the whole prefix, so a route added here
// can't forget it. Later admin routers (products, orders, ...) are mounted
// at the bottom of this file, after the guard. Rules: docs/SECURITY.md §4
// and §10.

export const admin = new Hono<UserEnv>()

admin.use("/admin/*", requireRole("admin"))

// Who is signed in to the admin area. The dashboard's shell calls this to
// decide between showing itself and "no access".
admin.get("/admin/me", (c) => c.json<AdminMeResponse>({ user: c.get("user") }))

// Type the password again to unlock risky actions (inviting an admin,
// changing a role, turning one off, resetting a password) for a few minutes.
// It applies to this session only. docs/SECURITY.md §1.
const reauthSchema = z.object({
  password: z
    .string()
    .min(1, "Enter your password.")
    .max(AUTH_LIMITS.passwordMax),
}) satisfies z.ZodType<ReauthRequest>

admin.post(
  "/admin/reauth",
  bodyLimit({
    maxSize: 4 * 1024,
    onError: () => {
      throw new HttpError(413, "That request is too large.")
    },
  }),
  async (c) => {
    const db = c.env.DB
    const user = c.get("user")
    const key = `reauth:${(await hashToken(user.id)).slice(0, 32)}`
    const blocked = await claimAttempts(db, [[key, 10]])
    if (blocked) {
      tooMany("Too many attempts. Wait 15 minutes and try again.", blocked)
    }
    // The body and the stored hash don't depend on each other: read both at once.
    const [body, stored] = await Promise.all([
      parseBody(c.req.raw, reauthSchema),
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
      body.password,
      stored
        ? {
            hash: stored.password_hash,
            salt: stored.password_salt,
            iterations: stored.password_iterations,
          }
        : null
    )
    // A 400, not a 401: the app sends a 401 to the sign-in page.
    if (!matches) {
      throw new HttpError(
        400,
        "That isn't your password. If you only sign in with Google, sign out and sign in again."
      )
    }

    const token = readSessionToken(c)
    const now = new Date()
    await db
      .prepare("UPDATE sessions SET reauthed_at = ? WHERE token_hash = ?")
      .bind(now.toISOString(), token ? await hashToken(token) : "")
      .run()
    await forgetAttempts(db, key)
    return c.json<ReauthResponse>({
      until: new Date(now.getTime() + REAUTH_MINUTES * 60_000).toISOString(),
    })
  }
)

// Every admin router is mounted here, after the guard, so it is covered.
admin.route("/", adminUsers)
admin.route("/", adminProducts)
admin.route("/", adminProductEdits)
// The import router has the fixed path /products/export, so it goes before the
// editor, whose /products/:id would otherwise take it.
admin.route("/", adminProductImport)
admin.route("/", adminProductEditor)
admin.route("/", adminProductImages)
admin.route("/", adminCategories)
admin.route("/", adminAudit)
