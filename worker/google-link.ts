import type { Context } from "hono"
import { deleteCookie, getCookie, setCookie } from "hono/cookie"

import { secureCookie } from "./auth"
import { STATE_MS, type GoogleIdentity } from "./google"
import type { AppEnv } from "./http"
import { hashToken, newSessionToken } from "./password"

// "Connect Google after a password login" (see migrations/0005). Google has
// proved the person controls an email; a password login proves they control
// the account with that email. Together, and only together, they may be
// linked.

const PROVIDER = "google"
const LINK_COOKIE = "__Host-jwerols_link"
const DEV_LINK_COOKIE = "jwerols_link"

const linkCookie = (c: Context<AppEnv>) =>
  secureCookie(c) ? LINK_COOKIE : DEV_LINK_COOKIE

/** Parks a confirmed Google identity until its owner logs in with the
 *  password. The token goes to this browser only, in an HttpOnly cookie. */
export async function startLink(c: Context<AppEnv>, identity: GoogleIdentity) {
  const db = c.env.DB
  const token = newSessionToken()
  const now = Date.now()
  await db.batch([
    db
      .prepare("DELETE FROM oauth_pending_links WHERE expires_at <= ?")
      .bind(new Date(now).toISOString()),
    db
      .prepare(
        `INSERT INTO oauth_pending_links (token_hash, provider, subject, email, expires_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .bind(
        await hashToken(token),
        PROVIDER,
        identity.subject,
        identity.email,
        new Date(now + STATE_MS).toISOString()
      ),
  ])
  setCookie(c, linkCookie(c), token, {
    httpOnly: true,
    secure: secureCookie(c),
    sameSite: "Lax",
    path: "/",
    maxAge: STATE_MS / 1000,
  })
}

/** Called after a successful password login. Links the waiting Google
 *  identity if there is one for this browser and it is for this account's
 *  email. The waiting identity is used up either way. Returns whether Google
 *  is now connected. */
export async function finishLink(
  c: Context<AppEnv>,
  user: { id: string; email: string }
) {
  const token = getCookie(c, linkCookie(c))
  if (!token) return false
  deleteCookie(c, linkCookie(c), { path: "/", secure: secureCookie(c) })

  const waiting = await c.env.DB.prepare(
    `DELETE FROM oauth_pending_links WHERE token_hash = ? AND expires_at > ?
     RETURNING provider, subject, email`
  )
    .bind(await hashToken(token), new Date().toISOString())
    .first<{ provider: string; subject: string; email: string }>()
  if (!waiting || waiting.email !== user.email) return false

  // OR IGNORE: if that Google account is somehow linked already, leave it.
  const result = await c.env.DB.prepare(
    "INSERT OR IGNORE INTO oauth_identities (provider, subject, user_id) VALUES (?, ?, ?)"
  )
    .bind(waiting.provider, waiting.subject, user.id)
    .run()
  return result.meta.changes > 0
}
