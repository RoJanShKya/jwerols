import { Hono, type Context } from "hono"
import { bodyLimit } from "hono/body-limit"
import { z } from "zod"

import { AUTH_LIMITS, type AccountProfile } from "../../shared/api"
import { sessionUser } from "../auth"
import { HttpError, parseBody, type AppEnv } from "../http"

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
