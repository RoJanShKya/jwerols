import { Hono, type Context } from "hono"
import { deleteCookie, getCookie, setCookie } from "hono/cookie"

import {
  AUTH_LIMITS,
  type GoogleError,
  type ProvidersResponse,
} from "../../shared/api"
import { secureCookie, startSession } from "../auth"
import {
  authorizationUrl,
  CALLBACK_PATH,
  exchangeCode,
  googleConfig,
  localPath,
  newAttempt,
  STATE_MS,
  type GoogleIdentity,
} from "../google"
import { startLink } from "../google-link"
import type { AppEnv } from "../http"
import { hashPassword, hashToken, newSessionToken } from "../password"
import { claimAttempts, ipKey } from "../rate-limit"

// Sign in with Google (docs/SECURITY.md). Both routes are page navigations,
// not fetch calls, so every outcome is a redirect: to the page the person came
// from, or back to /login?google=<code> (shared GOOGLE_ERRORS) to say why not.

export const google = new Hono<AppEnv>()

const PROVIDER = "google"
const STATE_COOKIE = "__Host-jwerols_oauth"
const DEV_STATE_COOKIE = "jwerols_oauth"

const stateCookie = (c: Context<AppEnv>) =>
  secureCookie(c) ? STATE_COOKIE : DEV_STATE_COOKIE

function back(c: Context<AppEnv>, error: GoogleError) {
  // The address holds a one-time code; never let it leak in a Referer header.
  c.header("Referrer-Policy", "no-referrer")
  return c.redirect(`/login?google=${error}`, 302)
}

google.get("/auth/providers", (c) =>
  c.json<ProvidersResponse>({ google: googleConfig(c.env) !== null })
)

google.get("/auth/google/start", async (c) => {
  const config = googleConfig(c.env)
  if (!config) return back(c, "unavailable")
  const db = c.env.DB

  const blocked = await claimAttempts(db, [[`google:ip:${await ipKey(c)}`, 20]])
  if (blocked) return back(c, "busy")

  const url = new URL(c.req.url)
  const attempt = await newAttempt()
  const now = Date.now()
  await db.batch([
    db
      .prepare("DELETE FROM oauth_states WHERE expires_at <= ?")
      .bind(new Date(now).toISOString()),
    db
      .prepare(
        `INSERT INTO oauth_states (state_hash, verifier, nonce, next, expires_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .bind(
        await hashToken(attempt.state),
        attempt.verifier,
        attempt.nonce,
        localPath(c.req.query("next"), url.origin),
        new Date(now + STATE_MS).toISOString()
      ),
  ])
  // The cookie ties the attempt to this browser: a link someone else started
  // is useless to a person who didn't.
  setCookie(c, stateCookie(c), attempt.state, {
    httpOnly: true,
    secure: secureCookie(c),
    sameSite: "Lax", // Google brings the person back with a top-level GET
    path: "/",
    maxAge: STATE_MS / 1000,
  })
  c.header("Referrer-Policy", "no-referrer")
  return c.redirect(
    authorizationUrl(config.clientId, url.origin + CALLBACK_PATH, attempt),
    302
  )
})

google.get("/auth/google/callback", async (c) => {
  const config = googleConfig(c.env)
  if (!config) return back(c, "unavailable")

  const state = c.req.query("state")
  const cookieState = getCookie(c, stateCookie(c))
  deleteCookie(c, stateCookie(c), { path: "/", secure: secureCookie(c) })
  if (!state || !cookieState || state !== cookieState) {
    return back(c, "expired")
  }
  // Each attempt works once: the row is deleted as it is read.
  const stored = await c.env.DB.prepare(
    `DELETE FROM oauth_states WHERE state_hash = ? AND expires_at > ?
     RETURNING verifier, nonce, next`
  )
    .bind(await hashToken(state), new Date().toISOString())
    .first<{ verifier: string; nonce: string; next: string }>()
  if (!stored) return back(c, "expired")

  if (c.req.query("error")) return back(c, "denied")
  const code = c.req.query("code")
  if (!code) return back(c, "failed")

  const result = await exchangeCode(
    config,
    new URL(c.req.url).origin + CALLBACK_PATH,
    code,
    stored
  )
  if (!result.ok) return back(c, result.reason)

  const outcome = await signInWithGoogle(c, result.identity)
  if (outcome !== "ok") return back(c, outcome)
  c.header("Referrer-Policy", "no-referrer")
  // Checked again here, not only when the attempt started.
  const destination = localPath(stored.next, new URL(c.req.url).origin)
  return c.redirect(destination, 302)
})

/** Finds or creates the account for this Google identity and signs it in. */
async function signInWithGoogle(
  c: Context<AppEnv>,
  identity: GoogleIdentity
): Promise<"ok" | "link" | "failed" | "disabled"> {
  const db = c.env.DB
  if (identity.email.length > AUTH_LIMITS.emailMax) return "failed"

  const known = await findLinkedUser(db, identity.subject)
  if (known) {
    // A turned-off account gets no session (and no cookie), only the reason.
    const off = await db
      .prepare(
        "SELECT 1 AS off FROM users WHERE id = ? AND disabled_at IS NOT NULL"
      )
      .bind(known)
      .first()
    if (off) return "disabled"
    await startSession(c, known)
    return "ok"
  }
  // The same email may already belong to a password account. Our sign-up
  // doesn't prove an email is theirs, so linking by email alone would let
  // someone pre-register another person's address and take over their
  // Google sign-in. Instead the Google identity waits until its owner logs
  // in with that account's password (worker/google-link.ts).
  const taken = await db
    .prepare("SELECT 1 AS found FROM users WHERE email = ?")
    .bind(identity.email)
    .first()
  if (taken) {
    await startLink(c, identity)
    return "link"
  }

  const id = crypto.randomUUID()
  // Google accounts have no password: the column still needs a value, so it
  // gets the hash of a random one that nobody ever sees.
  const password = await hashPassword(newSessionToken())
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
          identity.email,
          identity.name.slice(0, AUTH_LIMITS.nameMax),
          password.hash,
          password.salt,
          password.iterations
        ),
      db
        .prepare(
          "INSERT INTO oauth_identities (provider, subject, user_id) VALUES (?, ?, ?)"
        )
        .bind(PROVIDER, identity.subject, id),
    ])
  } catch (error) {
    if (!(error instanceof Error && /UNIQUE/i.test(error.message))) throw error
    // The same person's two tabs finished at once: the other one won.
    const winner = await findLinkedUser(db, identity.subject)
    if (!winner) {
      // Someone took that email between the check and the insert.
      await startLink(c, identity)
      return "link"
    }
    await startSession(c, winner)
  }
  return "ok"
}

async function findLinkedUser(db: D1Database, subject: string) {
  const row = await db
    .prepare(
      "SELECT user_id FROM oauth_identities WHERE provider = ? AND subject = ?"
    )
    .bind(PROVIDER, subject)
    .first<{ user_id: string }>()
  return row?.user_id ?? null
}
