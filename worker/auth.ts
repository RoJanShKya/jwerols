import type { Context } from "hono"
import { deleteCookie, getCookie, setCookie } from "hono/cookie"

import type { AuthUser } from "../shared/api"
import type { AppEnv } from "./http"
import { hashToken, newSessionToken } from "./password"

// Sessions (docs/SECURITY.md §1): a random 32-byte token in an HttpOnly
// cookie; D1 stores only its SHA-256. 30 days, moved forward at most once a
// day. The `__Host-` prefix makes the browser insist on Secure, Path=/ and no
// Domain, so no subdomain can set or overwrite the cookie. Plain
// http://localhost can't use the prefix, so local development uses the bare
// name.

export const SESSION_COOKIE = "__Host-jwerols_session"
export const DEV_SESSION_COOKIE = "jwerols_session"
const SESSION_MS = 30 * 24 * 60 * 60 * 1000
const REFRESH_MS = 24 * 60 * 60 * 1000

/** Secure everywhere except plain http://localhost in development. */
export function secureCookie(c: Context<AppEnv>) {
  const url = new URL(c.req.url)
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1"
  return !(
    String(c.env.ENVIRONMENT) === "development" &&
    url.protocol === "http:" &&
    local
  )
}

const cookieName = (c: Context<AppEnv>) =>
  secureCookie(c) ? SESSION_COOKIE : DEV_SESSION_COOKIE

export const readSessionToken = (c: Context<AppEnv>) =>
  getCookie(c, cookieName(c))

function writeCookie(c: Context<AppEnv>, token: string) {
  setCookie(c, cookieName(c), token, {
    httpOnly: true,
    secure: secureCookie(c),
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_MS / 1000,
  })
}

function clearCookie(c: Context<AppEnv>) {
  deleteCookie(c, cookieName(c), { path: "/", secure: secureCookie(c) })
}

type SessionRow = AuthUser & { refreshed_at: string }

/** The signed-in person, or null. An unknown or expired cookie is cleared. */
export async function sessionUser(c: Context<AppEnv>) {
  const token = readSessionToken(c)
  if (!token) return null
  const tokenHash = await hashToken(token)
  const now = new Date()
  const row = await c.env.DB.prepare(
    `SELECT u.id, u.name, u.email, s.refreshed_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ?`
  )
    .bind(tokenHash, now.toISOString())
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
  return { id: row.id, name: row.name, email: row.email } satisfies AuthUser
}

/** Signs the person in: creates the session and sets the cookie. This
 *  browser's previous session is deleted in the same batch, as are all
 *  expired ones. `before` runs first in the batch (signup puts the new
 *  account there, so the account and its session exist together or not at
 *  all). */
export async function startSession(
  c: Context<AppEnv>,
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
export async function endSession(c: Context<AppEnv>) {
  const token = readSessionToken(c)
  if (token) {
    await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await hashToken(token))
      .run()
  }
  clearCookie(c)
}
