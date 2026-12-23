import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import type {
  AuthResponse,
  MeResponse,
  ProvidersResponse,
} from "../../shared/api"
import app from "../index"
import { toBase64Url } from "../password"
import { api, cookieFrom, send, startTestEnv } from "./harness"

let env: Env
beforeAll(async () => {
  env = (await startTestEnv()).env
})
afterEach(() => vi.unstubAllGlobals())

const CLIENT_ID = "test-client-id.apps.googleusercontent.com"
const ORIGIN = "https://app.test"

// Calls a route like a browser navigation and keeps the redirect unfollowed.
let visitors = 0
// Each call comes from its own address (as separate people would), so one
// test's rate-limit count never spills into another. `ip` pins an address.
async function visit(
  path: string,
  cookie?: string,
  withEnv: Env = env,
  ip = `10.0.${Math.floor(++visitors / 250)}.${visitors % 250}`
) {
  return app.fetch(
    new Request(`${ORIGIN}/api${path}`, {
      redirect: "manual",
      headers: {
        "CF-Connecting-IP": ip,
        ...(cookie ? { Cookie: cookie } : {}),
      },
    }),
    withEnv
  )
}
const cookieOf = (res: Response) =>
  res.headers.get("Set-Cookie")?.split(";")[0] ?? ""

/** The id_token Google would return, with fields to override. */
function idToken(claims: Record<string, unknown>) {
  const part = (value: unknown) =>
    toBase64Url(new TextEncoder().encode(JSON.stringify(value)))
  return [part({ alg: "RS256", typ: "JWT" }), part(claims), "signature"].join(
    "."
  )
}

type Start = { state: string; nonce: string; cookie: string; url: URL }

async function start(next?: string): Promise<Start> {
  const res = await visit(
    `/auth/google/start${next === undefined ? "" : `?next=${encodeURIComponent(next)}`}`
  )
  expect(res.status).toBe(302)
  const url = new URL(res.headers.get("Location") ?? "")
  return {
    state: url.searchParams.get("state") ?? "",
    nonce: url.searchParams.get("nonce") ?? "",
    cookie: cookieOf(res),
    url,
  }
}

let counter = 0
/** Finishes a sign-in as Google would, with claims that can be overridden. */
async function finish(
  attempt: Start,
  claims: Record<string, unknown> = {},
  {
    code = "good-code",
    state = attempt.state,
    cookie = attempt.cookie,
    googleStatus = 200,
  }: {
    code?: string | null
    state?: string
    cookie?: string
    googleStatus?: number
  } = {}
) {
  const fetchMock = vi.fn(
    async (_url: string | URL | Request, init?: RequestInit) => {
      void init
      return googleStatus === 200
        ? Response.json({
            id_token: idToken({
              iss: "https://accounts.google.com",
              aud: CLIENT_ID,
              sub: `sub-${counter}`,
              exp: Math.floor(Date.now() / 1000) + 600,
              nonce: attempt.nonce,
              email: `person${counter}@example.com`,
              email_verified: true,
              name: "Test Person",
              ...claims,
            }),
          })
        : Response.json({ error: "invalid_grant" }, { status: googleStatus })
    }
  )
  vi.stubGlobal("fetch", fetchMock)
  const query = new URLSearchParams({ state })
  if (code !== null) query.set("code", code)
  const res = await visit(`/auth/google/callback?${query}`, cookie)
  return { res, fetchMock }
}

const where = (res: Response) => res.headers.get("Location")
const sessionOf = (res: Response) =>
  (res.headers.getSetCookie?.() ?? []).find((c) => /jwerols_session/.test(c))

describe("GET /api/auth/providers", () => {
  it("says Google is on when both values are set", async () => {
    const r = await api<ProvidersResponse>(env, "/auth/providers")
    expect(r.body).toEqual({ google: true })
  })

  it("says it is off when a value is missing", async () => {
    const off = { ...env, GOOGLE_CLIENT_SECRET: undefined }
    const res = await app.fetch(
      new Request(`${ORIGIN}/api/auth/providers`),
      off
    )
    expect(await res.json()).toEqual({ google: false })
  })
})

describe("GET /api/auth/google/start", () => {
  it("sends the person to Google with PKCE, state and nonce", async () => {
    const { url, cookie, state, nonce } = await start("/shop/rings?page=2")
    expect(url.origin + url.pathname).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth"
    )
    const q = url.searchParams
    expect(q.get("client_id")).toBe(CLIENT_ID)
    expect(q.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/google/callback`)
    expect(q.get("response_type")).toBe("code")
    expect(q.get("scope")).toBe("openid email profile")
    expect(q.get("code_challenge_method")).toBe("S256")
    expect(q.get("code_challenge")).toMatch(/^[\w-]{43}$/)
    expect(state.length).toBeGreaterThanOrEqual(40)
    expect(nonce.length).toBeGreaterThanOrEqual(20)
    expect(cookie).toBe(`__Host-jwerols_oauth=${state}`)
  })

  it("never keeps the raw state in the database, only its hash", async () => {
    const { state } = await start()
    const rows = await env.DB.prepare(
      "SELECT state_hash FROM oauth_states"
    ).all<{
      state_hash: string
    }>()
    expect(rows.results.some((r) => r.state_hash === state)).toBe(false)
  })

  it("sets a cookie that JavaScript cannot read and other sites cannot set", async () => {
    const res = await visit("/auth/google/start")
    const header = res.headers.get("Set-Cookie") ?? ""
    expect(header).toMatch(/HttpOnly/i)
    expect(header).toMatch(/Secure/i)
    expect(header).toMatch(/SameSite=Lax/i)
    expect(header).toMatch(/Path=\//)
    expect(header).not.toMatch(/Domain=/i)
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer")
  })

  it("goes back to /login when Google is not set up", async () => {
    const res = await visit("/auth/google/start", undefined, {
      ...env,
      GOOGLE_CLIENT_ID: undefined,
    })
    expect(res.status).toBe(302)
    expect(where(res)).toBe("/login?google=unavailable")
  })

  it("slows down a flood of attempts", async () => {
    let last = ""
    for (let i = 0; i < 25; i++) {
      const res = await visit(
        "/auth/google/start",
        undefined,
        env,
        "203.0.113.9"
      )
      last = where(res) ?? ""
    }
    expect(last).toBe("/login?google=busy")
  })
})

describe("GET /api/auth/google/callback", () => {
  it("creates an account, signs in and returns to the page they came from", async () => {
    counter++
    const attempt = await start("/shop/rings?page=2")
    const { res, fetchMock } = await finish(attempt)
    expect(res.status).toBe(302)
    expect(where(res)).toBe("/shop/rings?page=2")
    const session = sessionOf(res)
    expect(session).toBeTruthy()

    const me = await api<MeResponse>(env, "/auth/me", {
      cookie: session?.split(";")[0],
    })
    expect(me.body.user).toMatchObject({
      name: "Test Person",
      email: `person${counter}@example.com`,
    })

    // The code is traded with the PKCE verifier and the client secret.
    const call = fetchMock.mock.calls[0]
    expect(String(call?.[0])).toBe("https://oauth2.googleapis.com/token")
    const body = new URLSearchParams(String(call?.[1]?.body))
    expect(body.get("grant_type")).toBe("authorization_code")
    expect(body.get("code")).toBe("good-code")
    expect(body.get("client_secret")).toBe("test-client-secret")
    expect(body.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/google/callback`)
    const verifier = body.get("code_verifier") ?? ""
    const digest = new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))
    )
    expect(toBase64Url(digest)).toBe(
      attempt.url.searchParams.get("code_challenge")
    )
  })

  it("signs the same Google account into the same user next time", async () => {
    counter++
    const first = await finish(await start(), { sub: "repeat-sub" })
    const second = await finish(await start(), {
      sub: "repeat-sub",
      email: "changed-address@example.com",
    })
    expect(where(first.res)).toBe("/")
    expect(where(second.res)).toBe("/")
    expect(sessionOf(second.res)).toBeTruthy()
    const users = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM oauth_identities WHERE subject = 'repeat-sub'`
    ).first<{ n: number }>()
    expect(users?.n).toBe(1)
  })

  it("gives a turned-off account no session, only the reason", async () => {
    counter++
    const first = await finish(await start(), { sub: "off-sub" })
    expect(sessionOf(first.res)).toBeTruthy()
    await env.DB.prepare(
      `UPDATE users SET disabled_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = (SELECT user_id FROM oauth_identities WHERE subject = 'off-sub')`
    ).run()
    const again = await finish(await start(), { sub: "off-sub" })
    expect(where(again.res)).toBe("/login?google=disabled")
    expect(sessionOf(again.res)).toBeUndefined()
  })

  it("falls back to the start of the email when Google has no name", async () => {
    counter++
    const { res } = await finish(await start(), {
      name: undefined,
      email: "No.Name@Example.com",
    })
    const me = await api<MeResponse>(env, "/auth/me", {
      cookie: sessionOf(res)?.split(";")[0],
    })
    expect(me.body.user).toMatchObject({
      name: "no.name",
      email: "no.name@example.com",
    })
  })

  it("will not take another site's address as the place to return to", async () => {
    for (const next of [
      "https://evil.example/steal",
      "//evil.example",
      "/\\evil.example",
      "/login",
      "javascript:alert(1)",
    ]) {
      counter++
      const { res } = await finish(await start(next))
      expect(where(res)).toBe("/")
    }
  })

  it("uses an attempt only once", async () => {
    counter++
    const attempt = await start()
    expect(where((await finish(attempt)).res)).toBe("/")
    const again = await finish(attempt)
    expect(where(again.res)).toBe("/login?google=expired")
    expect(sessionOf(again.res)).toBeUndefined()
  })

  it("refuses an attempt that is not from this browser", async () => {
    counter++
    const attempt = await start()
    const noCookie = await finish(attempt, {}, { cookie: "" })
    expect(where(noCookie.res)).toBe("/login?google=expired")
    const other = await start()
    const wrongCookie = await finish(attempt, {}, { cookie: other.cookie })
    expect(where(wrongCookie.res)).toBe("/login?google=expired")
    expect(noCookie.fetchMock).not.toHaveBeenCalled()
    expect(wrongCookie.fetchMock).not.toHaveBeenCalled()
  })

  it("refuses a made-up state", async () => {
    const attempt = await start()
    const forged = await finish(
      attempt,
      {},
      {
        state: "x".repeat(43),
        cookie: `__Host-jwerols_oauth=${"x".repeat(43)}`,
      }
    )
    expect(where(forged.res)).toBe("/login?google=expired")
  })

  it("refuses an attempt that took too long", async () => {
    counter++
    const attempt = await start()
    await env.DB.prepare("UPDATE oauth_states SET expires_at = ?")
      .bind(new Date(Date.now() - 1000).toISOString())
      .run()
    const late = await finish(attempt)
    expect(where(late.res)).toBe("/login?google=expired")
    expect(late.fetchMock).not.toHaveBeenCalled()
  })

  it("tells the person when they cancelled on Google", async () => {
    const attempt = await start()
    vi.stubGlobal("fetch", vi.fn())
    const res = await visit(
      `/auth/google/callback?state=${attempt.state}&error=access_denied`,
      attempt.cookie
    )
    expect(where(res)).toBe("/login?google=denied")
    expect(fetch).not.toHaveBeenCalled()
  })

  it("fails safely when there is no code", async () => {
    const { res } = await finish(await start(), {}, { code: null })
    expect(where(res)).toBe("/login?google=failed")
  })

  it("fails safely when Google rejects the code", async () => {
    const { res } = await finish(await start(), {}, { googleStatus: 400 })
    expect(where(res)).toBe("/login?google=failed")
    expect(sessionOf(res)).toBeUndefined()
  })

  it("fails safely when Google cannot be reached", async () => {
    const attempt = await start()
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")))
    const res = await visit(
      `/auth/google/callback?state=${attempt.state}&code=x`,
      attempt.cookie
    )
    expect(where(res)).toBe("/login?google=failed")
  })

  it.each([
    ["another app's token", { aud: "someone-else" }],
    ["a different issuer", { iss: "https://evil.example" }],
    ["a replayed nonce", { nonce: "not-ours" }],
    ["an expired token", { exp: Math.floor(Date.now() / 1000) - 10 }],
    ["no subject", { sub: "" }],
    ["no email", { email: "" }],
  ])("refuses %s", async (_label, claims) => {
    counter++
    const { res } = await finish(await start(), claims)
    expect(where(res)).toBe("/login?google=failed")
    expect(sessionOf(res)).toBeUndefined()
  })

  it("refuses a token that is not a token", async () => {
    const attempt = await start()
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ id_token: "not.a.jwt" }))
    )
    const res = await visit(
      `/auth/google/callback?state=${attempt.state}&code=x`,
      attempt.cookie
    )
    expect(where(res)).toBe("/login?google=failed")
  })

  it("refuses an email Google has not verified", async () => {
    counter++
    const { res } = await finish(await start(), { email_verified: false })
    expect(where(res)).toBe("/login?google=unverified")
    expect(sessionOf(res)).toBeUndefined()
  })

  it("does not merge into a password account with the same email", async () => {
    counter++
    await signup("taken@example.com")
    const { res } = await finish(await start(), { email: "Taken@Example.com" })
    expect(where(res)).toBe("/login?google=link")
    expect(sessionOf(res)).toBeUndefined()
    expect(linkCookieOf(res)).toBeTruthy()
    expect(await linksOf("taken@example.com")).toBe(0)
  })
  it("clears its cookie whatever happens", async () => {
    const attempt = await start()
    const { res } = await finish(attempt, { aud: "wrong" })
    expect(res.headers.get("Set-Cookie")).toMatch(/jwerols_oauth=;/)
  })
})

// "Connect Google after a password login": Google confirmed an email that
// already has a password account, so the identity waits for that password.
const PASSWORD = "correct horse battery 9"
let people = 0

async function signup(email: string) {
  const res = await send<AuthResponse>(
    env,
    "POST",
    "/auth/signup",
    { name: "Pat", email, password: PASSWORD },
    { headers: { "CF-Connecting-IP": `10.9.0.${++people}` } }
  )
  expect(res.status).toBe(201)
  return res.body.user.id
}

const linkCookieOf = (res: Response) =>
  (res.headers.getSetCookie?.() ?? [])
    .find((c) => /jwerols_link=[^;]/.test(c))
    ?.split(";")[0]

const linksOf = async (email: string) =>
  (
    await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM oauth_identities
       WHERE user_id = (SELECT id FROM users WHERE email = ?)`
    )
      .bind(email)
      .first<{ n: number }>()
  )?.n

const pendingFor = async (email: string) =>
  (
    await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM oauth_pending_links WHERE email = ?"
    )
      .bind(email)
      .first<{ n: number }>()
  )?.n

/** Google confirms `email`; returns the link cookie the browser now holds. */
async function waitForPassword(email: string, sub: string) {
  const { res } = await finish(await start(), { email, sub })
  expect(where(res)).toBe("/login?google=link")
  const cookie = linkCookieOf(res)
  expect(cookie).toBeTruthy()
  return cookie ?? ""
}

function login(email: string, password: string, cookie?: string) {
  return send<AuthResponse>(
    env,
    "POST",
    "/auth/login",
    { email, password },
    {
      cookie,
      headers: { "CF-Connecting-IP": `10.9.1.${++people}` },
    }
  )
}

describe("connecting Google to a password account", () => {
  it("links when the right password is used on the same browser", async () => {
    const email = "link-ok@example.com"
    const userId = await signup(email)
    const cookie = await waitForPassword(email, "link-ok-sub")

    const done = await login(email, PASSWORD, cookie)
    expect(done.status).toBe(200)
    expect(done.body.googleLinked).toBe(true)
    expect(await linksOf(email)).toBe(1)
    expect(await pendingFor(email)).toBe(0)

    // From now on Google signs straight into that same account.
    const again = await finish(await start(), { email, sub: "link-ok-sub" })
    expect(where(again.res)).toBe("/")
    const me = await api<MeResponse>(env, "/auth/me", {
      cookie: sessionOf(again.res)?.split(";")[0],
    })
    expect(me.body.user?.id).toBe(userId)
  })

  it("does not link for a wrong password, and keeps waiting", async () => {
    const email = "link-wrong@example.com"
    await signup(email)
    const cookie = await waitForPassword(email, "link-wrong-sub")
    const bad = await login(email, "not the password 1", cookie)
    expect(bad.status).toBe(401)
    expect(await linksOf(email)).toBe(0)
    expect(await pendingFor(email)).toBe(1)

    // The right password afterwards still connects it.
    const good = await login(email, PASSWORD, cookie)
    expect(good.body.googleLinked).toBe(true)
  })

  it("does not link a different account's login", async () => {
    const email = "link-owner@example.com"
    const other = "link-other@example.com"
    await signup(email)
    await signup(other)
    const cookie = await waitForPassword(email, "link-mismatch-sub")

    const res = await login(other, PASSWORD, cookie)
    expect(res.status).toBe(200)
    expect(res.body.googleLinked).toBeUndefined()
    expect(await linksOf(other)).toBe(0)
    expect(await linksOf(email)).toBe(0)
    // Used up: logging in as the owner afterwards doesn't link either.
    const owner = await login(email, PASSWORD, cookie)
    expect(owner.body.googleLinked).toBeUndefined()
    expect(await linksOf(email)).toBe(0)
  })

  it("does not link after the 10 minutes are up", async () => {
    const email = "link-late@example.com"
    await signup(email)
    const cookie = await waitForPassword(email, "link-late-sub")
    await env.DB.prepare("UPDATE oauth_pending_links SET expires_at = ?")
      .bind(new Date(Date.now() - 1000).toISOString())
      .run()
    const res = await login(email, PASSWORD, cookie)
    expect(res.status).toBe(200)
    expect(res.body.googleLinked).toBeUndefined()
    expect(await linksOf(email)).toBe(0)
  })

  it("logs in normally when nothing is waiting", async () => {
    const email = "link-none@example.com"
    await signup(email)
    const res = await login(email, PASSWORD)
    expect(res.status).toBe(200)
    expect(res.body.googleLinked).toBeUndefined()
    expect(cookieFrom(res)).toMatch(/jwerols_session/)
  })

  it("will not link with a cookie from another browser", async () => {
    const email = "link-theft@example.com"
    await signup(email)
    await waitForPassword(email, "link-theft-sub")
    const res = await login(
      email,
      PASSWORD,
      "__Host-jwerols_link=made-up-token"
    )
    expect(res.body.googleLinked).toBeUndefined()
    expect(await linksOf(email)).toBe(0)
  })

  it("leaves a Google account that belongs to someone else alone", async () => {
    const email = "link-taken@example.com"
    await signup(email)
    const cookie = await waitForPassword(email, "link-taken-sub")
    // Meanwhile that Google account got linked to a different user.
    await env.DB.prepare(
      `INSERT INTO users (id, email, name, password_hash, password_salt, password_iterations)
       VALUES ('someone-else', 'someone-else@example.com', 'Sam', 'h', 's', 1)`
    ).run()
    await env.DB.prepare(
      `INSERT INTO oauth_identities (provider, subject, user_id)
       VALUES ('google', 'link-taken-sub', 'someone-else')`
    ).run()
    const res = await login(email, PASSWORD, cookie)
    expect(res.body.googleLinked).toBeUndefined()
    expect(await linksOf(email)).toBe(0)
  })
})
