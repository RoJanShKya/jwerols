import { z } from "zod"

import { fromBase64Url, toBase64Url } from "./password"

// Sign in with Google: the "authorization code" flow with PKCE
// (docs/SECURITY.md). The person is sent to Google, Google sends them back
// with a one-time code, and the server swaps that code for the person's
// identity. Nothing here touches the database; worker/routes/google.ts does.

export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
export const CALLBACK_PATH = "/api/auth/google/callback"
/** How long a sign-in can take between the button and Google's answer. */
export const STATE_MS = 10 * 60 * 1000

const encoder = new TextEncoder()
const randomToken = (bytes: number) =>
  toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)))

/** Both values are needed; with either missing the feature is off. */
export function googleConfig(env: Env) {
  const clientId = env.GOOGLE_CLIENT_ID?.trim()
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim()
  return clientId && clientSecret ? { clientId, clientSecret } : null
}

/** The random values behind one sign-in attempt. */
export async function newAttempt() {
  const verifier = randomToken(32)
  const challenge = toBase64Url(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", encoder.encode(verifier))
    )
  )
  return { state: randomToken(32), nonce: randomToken(16), verifier, challenge }
}

export function authorizationUrl(
  clientId: string,
  redirectUri: string,
  attempt: { state: string; nonce: string; challenge: string }
) {
  const url = new URL(GOOGLE_AUTH_URL)
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: attempt.challenge,
    code_challenge_method: "S256",
    // Always offer the account chooser: on a shared computer the person
    // should pick, not be signed in as whoever Google last remembered.
    prompt: "select_account",
  }).toString()
  return url.toString()
}

const tokenResponse = z.object({ id_token: z.string().min(1) })

const claimsSchema = z.object({
  iss: z.enum(["https://accounts.google.com", "accounts.google.com"]),
  aud: z.string(),
  sub: z.string().min(1).max(255),
  exp: z.number(),
  nonce: z.string(),
  email: z.string().min(1),
  email_verified: z.union([z.boolean(), z.literal("true")]),
  name: z.string().optional(),
})

export type GoogleIdentity = {
  subject: string
  email: string
  name: string
}

/** Why a Google answer was refused. */
export type GoogleFailure = "failed" | "unverified"

/** Trades the one-time code for the person's identity. The ID token comes
 *  straight from Google's token endpoint over TLS, which is why its
 *  signature need not be checked again (OpenID Connect Core §3.1.3.7); the
 *  claims still are: issuer, audience, expiry, nonce and a verified email. */
export async function exchangeCode(
  config: { clientId: string; clientSecret: string },
  redirectUri: string,
  code: string,
  stored: { verifier: string; nonce: string }
): Promise<
  { ok: true; identity: GoogleIdentity } | { ok: false; reason: GoogleFailure }
> {
  let response: Response
  try {
    response = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        code_verifier: stored.verifier,
      }),
      signal: AbortSignal.timeout(8000),
    })
  } catch {
    return { ok: false, reason: "failed" }
  }
  if (!response.ok) return { ok: false, reason: "failed" }

  const token = tokenResponse.safeParse(await response.json().catch(() => null))
  const claims = token.success ? readClaims(token.data.id_token) : null
  if (!claims) return { ok: false, reason: "failed" }
  const now = Math.floor(Date.now() / 1000)
  if (
    claims.aud !== config.clientId ||
    claims.nonce !== stored.nonce ||
    claims.exp <= now
  ) {
    return { ok: false, reason: "failed" }
  }
  if (claims.email_verified !== true && claims.email_verified !== "true") {
    return { ok: false, reason: "unverified" }
  }
  const email = claims.email.trim().toLowerCase()
  return {
    ok: true,
    identity: {
      subject: claims.sub,
      email,
      name: claims.name?.trim() || email.split("@")[0] || email,
    },
  }
}

function readClaims(idToken: string) {
  const payload = idToken.split(".")[1]
  if (!payload) return null
  try {
    const json: unknown = JSON.parse(
      new TextDecoder().decode(fromBase64Url(payload))
    )
    const parsed = claimsSchema.safeParse(json)
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** A path on this site to return to after signing in, or "/". Never another
 *  address, and never a sign-in page (that would just show the form again). */
export function localPath(next: string | undefined, origin: string) {
  if (!next || !/^\/(?![/\\])/.test(next)) return "/"
  try {
    const url = new URL(next, origin)
    if (url.origin !== origin) return "/"
    if (url.pathname === "/login" || url.pathname === "/signup") return "/"
    return url.pathname + url.search
  } catch {
    return "/"
  }
}
