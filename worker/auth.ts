import type { Context } from "hono"
import { deleteCookie, getCookie, setCookie } from "hono/cookie"
import { createMiddleware } from "hono/factory"

import {
  ADMIN_SESSION_HOURS,
  REAUTH_MINUTES,
  type AuthUser,
  type Role,
} from "../shared/api"
import { HttpError, reauthRequired, type AppEnv } from "./http"
import { hashToken, newSessionToken } from "./password"

// Sessions (docs/SECURITY.md §1): a random 32-byte token in an HttpOnly
// cookie; D1 stores only its SHA-256. 30 days, moved forward at most once a
// day. The `__Host-` prefix makes the browser insist on Secure, Path=/ and no
// Domain, so no subdomain can set or overwrite the cookie. Plain
// http://localhost can't use the prefix, so local development uses the bare
// name.

// Any route's context: the plain one, or a signed-in one from requireRole.
type Ctx = Context<AppEnv> | Context<UserEnv>

export const SESSION_COOKIE = "__Host-jwerols_session"
export const DEV_SESSION_COOKIE = "jwerols_session"
const SESSION_MS = 30 * 24 * 60 * 60 * 1000
const REFRESH_MS = 24 * 60 * 60 * 1000
// Admins: the session ends this long after sign-in, whatever they do.
const ADMIN_SESSION_MS = ADMIN_SESSION_HOURS * 60 * 60 * 1000
const REAUTH_MS = REAUTH_MINUTES * 60 * 1000

/** Secure everywhere except plain http://localhost in development. */
export function secureCookie(c: Ctx) {
  const url = new URL(c.req.url)
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1"
  return !(
    String(c.env.ENVIRONMENT) === "development" &&
    url.protocol === "http:" &&
    local
  )
}

const cookieName = (c: Ctx) =>
  secureCookie(c) ? SESSION_COOKIE : DEV_SESSION_COOKIE

export const readSessionToken = (c: Ctx) => getCookie(c, cookieName(c))

function writeCookie(c: Ctx, token: string) {
  setCookie(c, cookieName(c), token, {
    httpOnly: true,
    secure: secureCookie(c),
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_MS / 1000,
  })
}

function clearCookie(c: Ctx) {
  deleteCookie(c, cookieName(c), { path: "/", secure: secureCookie(c) })
}

type SessionRow = Omit<AuthUser, "mustChangePassword"> & {
  must_change_password: number
  refreshed_at: string
  created_at: string
  reauthed_at: string | null
}

/** The signed-in person, or null. An unknown or expired cookie is cleared.
 *  A turned-off account, and a temporary password that has run out, count as
 *  signed out. This does NOT enforce "choose a new password first": routes
 *  that call it directly (me, change password, log out) are the only ones
 *  allowed to work in that state. Everything else goes through requireRole. */
export async function sessionUser(c: Ctx) {
  return (await loadSession(c))?.user ?? null
}

/** The person and when this session last proved the password (signing in or
 *  typing it again). Admin sessions also end 12 hours after sign-in, and
 *  using the site doesn't extend that. */
async function loadSession(c: Ctx) {
  const token = readSessionToken(c)
  if (!token) return null
  const tokenHash = await hashToken(token)
  const now = new Date()
  const row = await c.env.DB.prepare(
    `SELECT u.id, u.name, u.email, u.role, u.must_change_password,
            s.refreshed_at, s.created_at, s.reauthed_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ?
        AND u.disabled_at IS NULL
        AND NOT (u.must_change_password = 1
                 AND u.temp_password_expires_at <= ?)
        AND (u.role != 'admin' OR s.created_at > ?)`
  )
    .bind(
      tokenHash,
      now.toISOString(),
      now.toISOString(),
      new Date(now.getTime() - ADMIN_SESSION_MS).toISOString()
    )
    .first<SessionRow>()
  if (!row) {
    clearCookie(c)
    return null
  }
  if (now.getTime() - new Date(row.refreshed_at).getTime() > REFRESH_MS) {
    await c.env.DB.prepare(
      "UPDATE sessions SET refreshed_at = ?, expires_at = ? WHERE token_hash = ?"
    )
      .bind(
        now.toISOString(),
        new Date(now.getTime() + SESSION_MS).toISOString(),
        tokenHash
      )
      .run()
    writeCookie(c, token)
  }
  return {
    user: {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      mustChangePassword: row.must_change_password === 1,
    } satisfies AuthUser,
    // ISO times sort as text. Signing in counts as typing the password.
    authAt:
      row.reauthed_at && row.reauthed_at > row.created_at
        ? row.reauthed_at
        : row.created_at,
  }
}

/** Signed-in routes: a handler reads the caller with `c.get("user")`. */
export type UserEnv = AppEnv & {
  Variables: { user: AuthUser; authAt: string }
}

/** Lets only the listed roles through (docs/SECURITY.md §4). Signed out is a
 *  401; signed in with the wrong role is a 403. The role comes from the
 *  database through the session, never from the request. */
export const requireRole = (...roles: Role[]) =>
  createMiddleware<UserEnv>(async (c, next) => {
    const session = await loadSession(c)
    if (!session) {
      throw new HttpError(401, "You're signed out. Sign in to continue.")
    }
    const { user } = session
    if (!roles.includes(user.role)) {
      throw new HttpError(403, "Your account can't use this part of the site.")
    }
    // A temporary password only opens "who am I", change password and log
    // out (docs/SECURITY.md §1). Everything behind a role guard waits.
    if (user.mustChangePassword) {
      throw new HttpError(403, "Choose a new password first.")
    }
    c.set("user", user)
    c.set("authAt", session.authAt)
    await next()
  })

/** For risky routes, after requireRole: the password must have been typed
 *  (at sign-in or through POST /api/admin/reauth) in the last 10 minutes.
 *  Otherwise a 403 with code "reauth_required" tells the app to ask. A
 *  stolen session can then read, but can't invite, promote or reset. */
export const requireRecentAuth = createMiddleware<UserEnv>(async (c, next) => {
  if (Date.now() - new Date(c.get("authAt")).getTime() > REAUTH_MS) {
    throw reauthRequired()
  }
  await next()
})

/** Signs the person in: creates the session and sets the cookie. This
 *  browser's previous session is deleted in the same batch, as are all
 *  expired ones. `before` runs first in the batch (signup puts the new
 *  account there, so the account and its session exist together or not at
 *  all). */
export async function startSession(
  c: Ctx,
  userId: string,
  before: D1PreparedStatement[] = []
) {
  const db = c.env.DB
  const token = newSessionToken()
  const now = new Date()
  const iso = now.toISOString()
  const previous = readSessionToken(c)
  await db.batch([
    ...before,
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(iso),
    ...(previous
      ? [
          db
            .prepare("DELETE FROM sessions WHERE token_hash = ?")
            .bind(await hashToken(previous)),
        ]
      : []),
    db
      .prepare(
        `INSERT INTO sessions (token_hash, user_id, refreshed_at, expires_at)
         VALUES (?, ?, ?, ?)`
      )
      .bind(
        await hashToken(token),
        userId,
        iso,
        new Date(now.getTime() + SESSION_MS).toISOString()
      ),
  ])
  writeCookie(c, token)
}

/** Signs out this browser. Safe to call when already signed out. */
export async function endSession(c: Ctx) {
  const token = readSessionToken(c)
  if (token) {
    await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await hashToken(token))
      .run()
  }
  clearCookie(c)
}
