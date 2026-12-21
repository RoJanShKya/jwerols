import { Hono, type Context } from "hono"
import { z } from "zod"

import {
  AUTH_LIMITS,
  ROLES,
  TEMP_PASSWORD_HOURS,
  type AdminAccount,
  type AdminAccountResponse,
  type AdminListResponse,
  type Role,
  type TemporaryPasswordResponse,
} from "../../shared/api"
import { auditStatement } from "../audit"
import { requireRecentAuth, type UserEnv } from "../auth"
import { HttpError, parseBody } from "../http"
import { hashPassword, temporaryPassword } from "../password"
import { claimAttempts, tooMany } from "../rate-limit"

// Admin accounts: list, invite, change a role, turn off and on, and hand out
// a new temporary password. Mounted inside the guarded admin router
// (worker/routes/admin.ts), so every route here needs an admin already.
//
// The rules, from docs/SECURITY.md §1 and §4:
// - Nobody changes their own access ("Ask another admin"): so nobody raises
//   their own role, and nobody locks themselves out by mistake.
// - There is always at least one admin who can act: on, and with a password
//   they chose themselves (an invite nobody has used yet doesn't count). The
//   check is part of the same SQL statement as the change, so two admins
//   removing each other at the same moment can't both succeed, and the
//   statement also re-checks that the person making the change can still act
//   (their session may have been ended a moment ago).
// - A role change, turning off, or a reset ends that person's sessions.
// - Every change needs the password typed again in the last 10 minutes
//   (requireRecentAuth), so a stolen session can look but not change.
// - Every change writes an audit row in the same batch. Passwords never go
//   in it.
// - An invite creates a new account only. An existing email is refused: our
//   sign-up doesn't prove an email is the person's, so promoting an account
//   by email could make an admin of whoever registered that address first.

export const adminUsers = new Hono<UserEnv>()

const ID = /^[A-Za-z0-9_-]{1,64}$/
const NOT_FOUND = "That account doesn't exist."
const NOT_YOU = "You can't change your own access. Ask another admin."
const LAST_ADMIN = "There must always be one admin who can sign in and act."
const TURN_ON_FIRST = "Turn this admin back on before changing their role."
const NO_ACCESS = "Your account can't use this part of the site."

// An admin who can act: on, and past the temporary password.
const CAN_ACT =
  "role = 'admin' AND disabled_at IS NULL AND must_change_password = 0"

/** SQL: the person making the change (placeholder `actor`) can still act. */
export const actorCanAct = (actor: string) =>
  `EXISTS (SELECT 1 FROM users WHERE id = ${actor} AND ${CAN_ACT})`

/** SQL: after this change, someone other than the account `target` (a
 *  placeholder) can still act. */
export const anotherAdminCanAct = (target: string) =>
  `(SELECT COUNT(*) FROM users WHERE ${CAN_ACT} AND id != ${target}) >= 1`

type Row = {
  id: string
  name: string
  email: string
  role: Role
  created_at: string
  disabled_at: string | null
  must_change_password: number
  temp_password_expires_at: string | null
}

const COLUMNS = `id, name, email, role, created_at, disabled_at,
                 must_change_password, temp_password_expires_at`

const toAccount = (row: Row): AdminAccount => ({
  id: row.id,
  name: row.name,
  email: row.email,
  role: row.role,
  createdAt: row.created_at,
  disabledAt: row.disabled_at,
  passwordPending: row.must_change_password === 1,
  passwordExpiresAt: row.temp_password_expires_at,
})

async function load(db: D1Database, id: string) {
  if (!ID.test(id)) return null
  return db
    .prepare(`SELECT ${COLUMNS} FROM users WHERE id = ?`)
    .bind(id)
    .first<Row>()
}

async function mustLoad(db: D1Database, id: string) {
  const row = await load(db, id)
  if (!row) throw new HttpError(404, NOT_FOUND)
  return row
}

/** The account a change is aimed at: it must exist and must not be the
 *  caller. */
async function target(c: Context<UserEnv>) {
  const row = await mustLoad(c.env.DB, c.req.param("id") ?? "")
  if (row.id === c.get("user").id) throw new HttpError(403, NOT_YOU)
  return row
}

/** Why a guarded change did nothing: the person making it lost their access
 *  a moment ago (403), or it would have left nobody able to act (409). */
async function refusal(db: D1Database, actorId: string, message: string) {
  const stillAllowed = await db
    .prepare(`SELECT 1 AS ok FROM users WHERE id = ? AND ${CAN_ACT}`)
    .bind(actorId)
    .first()
  return stillAllowed
    ? new HttpError(409, message)
    : new HttpError(403, NO_ACCESS)
}

/** The audit row for a change, then the end of the target's sessions, both
 *  only if the statement before them changed something. */
const afterChange = (
  db: D1Database,
  actorId: string,
  userId: string,
  audit: Parameters<typeof auditStatement>[2],
  { endSessions = true } = {}
) => [
  auditStatement(db, { id: actorId }, audit),
  ...(endSessions
    ? [
        db
          .prepare("DELETE FROM sessions WHERE user_id = ? AND changes() > 0")
          .bind(userId),
      ]
    : []),
]

// The guarded statements, exported so the tests can run them as a person
// whose access has just ended.
export const roleChangeStatement = (
  db: D1Database,
  actorId: string,
  targetId: string,
  role: Role
) =>
  db
    .prepare(
      `UPDATE users SET role = ?1
        WHERE id = ?2 AND role != ?1 AND ${actorCanAct("?3")}
          AND (?1 = 'admin' OR (disabled_at IS NULL AND ${anotherAdminCanAct("?2")}))`
    )
    .bind(role, targetId, actorId)

export const deactivateStatement = (
  db: D1Database,
  actorId: string,
  targetId: string
) =>
  db
    .prepare(
      `UPDATE users SET disabled_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ?1 AND role = 'admin' AND disabled_at IS NULL
          AND ${actorCanAct("?2")} AND ${anotherAdminCanAct("?1")}`
    )
    .bind(targetId, actorId)

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(
    z
      .email({ error: "Enter a valid email address." })
      .max(AUTH_LIMITS.emailMax, "That email address is too long.")
  )

const inviteSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter their name.")
    .max(
      AUTH_LIMITS.nameMax,
      `Use ${AUTH_LIMITS.nameMax} characters or fewer.`
    ),
  email: emailSchema,
})

const roleSchema = z.object({
  role: z.enum(ROLES, { error: "Choose customer or admin." }),
})

/** Handing out temporary passwords is rate limited per admin. */
async function limitTemporaryPasswords(db: D1Database, adminId: string) {
  const blocked = await claimAttempts(db, [[`admin-temp:${adminId}`, 20]])
  if (blocked) {
    tooMany(
      "You've made a lot of temporary passwords. Wait 15 minutes and try again.",
      blocked
    )
  }
}

const tempExpiry = () =>
  new Date(Date.now() + TEMP_PASSWORD_HOURS * 3_600_000).toISOString()

adminUsers.get("/admin/admins", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT ${COLUMNS} FROM users WHERE role = 'admin' ORDER BY created_at, rowid`
  ).all<Row>()
  return c.json<AdminListResponse>({ admins: results.map(toAccount) })
})

// Invite: a new admin account with a temporary password, shown once.
adminUsers.post("/admin/admins", requireRecentAuth, async (c) => {
  const db = c.env.DB
  const actor = c.get("user")
  await limitTemporaryPasswords(db, actor.id)
  const body = await parseBody(c.req.raw, inviteSchema)

  const taken = new HttpError(
    409,
    "That email already has an account. Invite a different email."
  )
  const exists = await db
    .prepare("SELECT 1 AS found FROM users WHERE email = ?")
    .bind(body.email)
    .first()
  if (exists) throw taken

  const id = crypto.randomUUID()
  const password = temporaryPassword()
  const hashed = await hashPassword(password)
  let created: D1Result[]
  try {
    created = await db.batch([
      db
        .prepare(
          `INSERT INTO users
             (id, email, name, role, password_hash, password_salt, password_iterations,
              must_change_password, temp_password_expires_at)
           SELECT ?1, ?2, ?3, 'admin', ?4, ?5, ?6, 1, ?7
            WHERE ${actorCanAct("?8")}`
        )
        .bind(
          id,
          body.email,
          body.name,
          hashed.hash,
          hashed.salt,
          hashed.iterations,
          tempExpiry(),
          actor.id
        ),
      ...afterChange(
        db,
        actor.id,
        id,
        {
          action: "admin.invite",
          entity: "user",
          entityId: id,
          after: { role: "admin" },
        },
        { endSessions: false }
      ),
    ])
  } catch (error) {
    if (error instanceof Error && /UNIQUE/i.test(error.message)) throw taken
    throw error
  }
  if (created[0]?.meta.changes === 0) throw new HttpError(403, NO_ACCESS)
  return c.json<TemporaryPasswordResponse>(
    { admin: toAccount(await mustLoad(db, id)), temporaryPassword: password },
    201
  )
})

// Change someone's role. Raising a customer to admin or lowering an admin.
adminUsers.patch("/admin/users/:id/role", requireRecentAuth, async (c) => {
  const db = c.env.DB
  const actor = c.get("user")
  // The account and the body don't depend on each other: read both at once.
  const [row, { role }] = await Promise.all([
    target(c),
    parseBody(c.req.raw, roleSchema),
  ])
  if (row.role === role)
    return c.json<AdminAccountResponse>({ admin: toAccount(row) })
  // A turned-off admin who became a customer could never be turned back on
  // (turning on is for admins), so the order is: on first, then change.
  if (row.role === "admin" && row.disabled_at) {
    throw new HttpError(409, TURN_ON_FIRST)
  }

  const [change] = await db.batch([
    roleChangeStatement(db, actor.id, row.id, role),
    ...afterChange(db, actor.id, row.id, {
      action: "user.role.set",
      entity: "user",
      entityId: row.id,
      before: { role: row.role },
      after: { role },
    }),
  ])
  if (change.meta.changes === 0) {
    const now = await mustLoad(db, row.id)
    if (now.role === role)
      return c.json<AdminAccountResponse>({ admin: toAccount(now) })
    throw await refusal(db, actor.id, LAST_ADMIN)
  }
  return c.json<AdminAccountResponse>({
    admin: toAccount(await mustLoad(db, row.id)),
  })
})

// Turn an admin off: they can't sign in and their sessions end now.
adminUsers.post("/admin/users/:id/deactivate", requireRecentAuth, async (c) => {
  const db = c.env.DB
  const actor = c.get("user")
  const row = await target(c)
  if (row.role !== "admin") throw new HttpError(404, NOT_FOUND)
  if (row.disabled_at)
    return c.json<AdminAccountResponse>({ admin: toAccount(row) })

  const [change] = await db.batch([
    deactivateStatement(db, actor.id, row.id),
    ...afterChange(db, actor.id, row.id, {
      action: "admin.deactivate",
      entity: "user",
      entityId: row.id,
    }),
  ])
  if (change.meta.changes === 0) {
    const now = await mustLoad(db, row.id)
    if (now.disabled_at)
      return c.json<AdminAccountResponse>({ admin: toAccount(now) })
    throw await refusal(db, actor.id, LAST_ADMIN)
  }
  return c.json<AdminAccountResponse>({
    admin: toAccount(await mustLoad(db, row.id)),
  })
})

// Turn an admin back on. They sign in with the password they had.
adminUsers.post("/admin/users/:id/reactivate", requireRecentAuth, async (c) => {
  const db = c.env.DB
  const actor = c.get("user")
  const row = await target(c)
  if (row.role !== "admin") throw new HttpError(404, NOT_FOUND)
  if (!row.disabled_at)
    return c.json<AdminAccountResponse>({ admin: toAccount(row) })

  const [change] = await db.batch([
    db
      .prepare(
        `UPDATE users SET disabled_at = NULL
          WHERE id = ?1 AND role = 'admin' AND disabled_at IS NOT NULL
            AND ${actorCanAct("?2")}`
      )
      .bind(row.id, actor.id),
    ...afterChange(
      db,
      actor.id,
      row.id,
      { action: "admin.reactivate", entity: "user", entityId: row.id },
      { endSessions: false }
    ),
  ])
  if (change.meta.changes === 0) {
    const now = await mustLoad(db, row.id)
    if (!now.disabled_at)
      return c.json<AdminAccountResponse>({ admin: toAccount(now) })
    throw new HttpError(403, NO_ACCESS)
  }
  return c.json<AdminAccountResponse>({
    admin: toAccount(await mustLoad(db, row.id)),
  })
})

// A new temporary password for an admin who lost theirs or never used the
// invite in time. The old password stops working and their sessions end.
adminUsers.post(
  "/admin/users/:id/temporary-password",
  requireRecentAuth,
  async (c) => {
    const db = c.env.DB
    const actor = c.get("user")
    const row = await target(c)
    if (row.role !== "admin") throw new HttpError(404, NOT_FOUND)
    await limitTemporaryPasswords(db, actor.id)

    const password = temporaryPassword()
    const hashed = await hashPassword(password)
    const [change] = await db.batch([
      db
        .prepare(
          `UPDATE users SET password_hash = ?1, password_salt = ?2, password_iterations = ?3,
                must_change_password = 1, temp_password_expires_at = ?4
          WHERE id = ?5 AND role = 'admin' AND ${actorCanAct("?6")}`
        )
        .bind(
          hashed.hash,
          hashed.salt,
          hashed.iterations,
          tempExpiry(),
          row.id,
          actor.id
        ),
      ...afterChange(db, actor.id, row.id, {
        action: "admin.password.reset",
        entity: "user",
        entityId: row.id,
      }),
    ])
    if (change.meta.changes === 0) throw new HttpError(403, NO_ACCESS)
    return c.json<TemporaryPasswordResponse>({
      admin: toAccount(await mustLoad(db, row.id)),
      temporaryPassword: password,
    })
  }
)
