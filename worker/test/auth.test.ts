import { beforeAll, describe, expect, it } from "vitest"

import type { AuthResponse, MeResponse } from "../../shared/api"
import { api, cookieFrom, send, startTestEnv } from "./harness"

let env: Env
beforeAll(async () => {
  ;({ env } = await startTestEnv())
})

type Failure = { error: string }

// Every test uses its own address, so the rate limits of one don't spill
// into another.
let nextAddress = 1
const fresh = () => ({ "CF-Connecting-IP": `203.0.113.${nextAddress++}` })

const sendFrom = (
  headers: Record<string, string>,
  path: string,
  body: unknown,
  cookie?: string
) => send<AuthResponse & Failure>(env, "POST", path, body, { headers, cookie })

async function signUp(email: string, headers = fresh()) {
  return sendFrom(headers, "/auth/signup", {
    name: "Sita Rai",
    email,
    password: "correct horse battery",
  })
}

describe("sign up and who am I", () => {
  it("says nobody is signed in, without an error", async () => {
    const me = await api<MeResponse>(env, "/auth/me")
    expect(me.status).toBe(200)
    expect(me.body).toEqual({ user: null })
    expect(me.headers.get("Cache-Control")).toBe("private, no-store")
  })

  it("creates an account, signs the person in and sets a safe cookie", async () => {
    const res = await signUp("Sita@Example.com")
    expect(res.status).toBe(201)
    expect(res.body.user).toMatchObject({
      name: "Sita Rai",
      email: "sita@example.com",
    })

    const setCookie = res.headers.get("Set-Cookie") ?? ""
    expect(setCookie).toMatch(/^__Host-jwerols_session=/)
    expect(setCookie).toMatch(/HttpOnly/i)
    expect(setCookie).toMatch(/Secure/i)
    expect(setCookie).toMatch(/SameSite=Lax/i)
    expect(setCookie).toMatch(/Path=\//i)
    expect(setCookie).not.toMatch(/Domain=/i)

    const me = await api<MeResponse>(env, "/auth/me", {
      cookie: cookieFrom(res),
    })
    expect(me.body.user).toMatchObject({ email: "sita@example.com" })
  })

  it("stores a hash of the password and of the session token, never the originals", async () => {
    const res = await signUp("hash@example.com")
    const token = cookieFrom(res).split("=")[1]
    const user = await env.DB.prepare(
      "SELECT password_hash, password_salt, password_iterations FROM users WHERE email = ?"
    )
      .bind("hash@example.com")
      .first<{
        password_hash: string
        password_salt: string
        password_iterations: number
      }>()
    expect(user?.password_hash).not.toContain("correct horse")
    expect(user?.password_salt).toBeTruthy()
    expect(user?.password_iterations).toBe(100_000)

    const stored = await env.DB.prepare("SELECT token_hash FROM sessions").all<{
      token_hash: string
    }>()
    expect(stored.results.map((row) => row.token_hash)).not.toContain(token)
  })

  it("refuses an email that already has an account, in any capitalisation", async () => {
    await signUp("twice@example.com")
    const again = await signUp("TWICE@example.com")
    expect(again.status).toBe(409)
    expect(again.body.error).toMatch(/already exists/)
  })

  it.each([
    [{ name: "", email: "a@example.com", password: "long enough pw" }, "name"],
    [{ name: "A", email: "not-an-email", password: "long enough pw" }, "email"],
    [{ name: "A", email: "a@example.com", password: "short" }, "password"],
  ])("rejects bad sign-up input (%#)", async (body, field) => {
    const res = await sendFrom(fresh(), "/auth/signup", body)
    expect(res.status).toBe(400)
    expect(res.body.error).toContain(`Check "${field}"`)
  })
})

describe("sign in and out", () => {
  it("gives a wrong password and an unknown email the same answer", async () => {
    await signUp("known@example.com")
    const wrong = await sendFrom(fresh(), "/auth/login", {
      email: "known@example.com",
      password: "not the password",
    })
    const unknown = await sendFrom(fresh(), "/auth/login", {
      email: "nobody@example.com",
      password: "not the password",
    })
    expect(wrong.status).toBe(401)
    expect(unknown.status).toBe(401)
    expect(wrong.body.error).toBe("That email and password don't match.")
    expect(unknown.body.error).toBe(wrong.body.error)
    expect(wrong.headers.get("Set-Cookie")).toBeNull()
  })

  it("signs in with the right password, ignoring capitalisation of the email", async () => {
    await signUp("login@example.com")
    const res = await sendFrom(fresh(), "/auth/login", {
      email: " LOGIN@example.com ",
      password: "correct horse battery",
    })
    expect(res.status).toBe(200)
    expect(res.body.user.email).toBe("login@example.com")
    const me = await api<MeResponse>(env, "/auth/me", {
      cookie: cookieFrom(res),
    })
    expect(me.body.user?.email).toBe("login@example.com")
  })

  it("replaces this browser's old session when signing in again", async () => {
    const first = await signUp("replace@example.com")
    const second = await sendFrom(
      fresh(),
      "/auth/login",
      { email: "replace@example.com", password: "correct horse battery" },
      cookieFrom(first)
    )
    const old = await api<MeResponse>(env, "/auth/me", {
      cookie: cookieFrom(first),
    })
    const current = await api<MeResponse>(env, "/auth/me", {
      cookie: cookieFrom(second),
    })
    expect(old.body.user).toBeNull()
    expect(current.body.user?.email).toBe("replace@example.com")
  })

  it("signs out: the session is gone and the cookie is cleared", async () => {
    const res = await signUp("logout@example.com")
    const cookie = cookieFrom(res)
    const out = await sendFrom(fresh(), "/auth/logout", {}, cookie)
    expect(out.status).toBe(200)
    expect(out.headers.get("Set-Cookie")).toMatch(/Max-Age=0|Expires=/i)
    const me = await api<MeResponse>(env, "/auth/me", { cookie })
    expect(me.body.user).toBeNull()
  })

  it("treats an expired session as signed out", async () => {
    const res = await signUp("expired@example.com")
    await env.DB.prepare("UPDATE sessions SET expires_at = ?")
      .bind("2000-01-01T00:00:00.000Z")
      .run()
    const me = await api<MeResponse>(env, "/auth/me", {
      cookie: cookieFrom(res),
    })
    expect(me.body.user).toBeNull()
  })
})

describe("protection", () => {
  it("refuses a change that doesn't come from the app's own pages", async () => {
    const noOrigin = await send<Failure>(
      env,
      "POST",
      "/auth/login",
      { email: "a@example.com", password: "x" },
      { headers: { Origin: "" } }
    )
    const otherSite = await send<Failure>(
      env,
      "POST",
      "/auth/login",
      { email: "a@example.com", password: "x" },
      { headers: { Origin: "https://evil.example" } }
    )
    expect(noOrigin.status).toBe(403)
    expect(otherSite.status).toBe(403)
  })

  it("slows down repeated wrong passwords, and says how long to wait", async () => {
    await signUp("limit@example.com")
    const headers = fresh()
    let last: Awaited<ReturnType<typeof sendFrom>> | undefined
    for (let attempt = 0; attempt < 11; attempt++) {
      last = await sendFrom(headers, "/auth/login", {
        email: "limit@example.com",
        password: "wrong password",
      })
    }
    expect(last?.status).toBe(429)
    expect(last?.body.error).toMatch(/Too many sign-in attempts/)
    expect(Number(last?.headers.get("Retry-After"))).toBeGreaterThan(0)

    // Even the right password waits, so guessing can't continue.
    const right = await sendFrom(headers, "/auth/login", {
      email: "limit@example.com",
      password: "correct horse battery",
    })
    expect(right.status).toBe(429)
  })
})

describe("more protection", () => {
  it("only one of two sign-ups at the same moment gets the email", async () => {
    const [a, b] = await Promise.all([
      signUp("race@example.com"),
      signUp("race@example.com"),
    ])
    expect([a.status, b.status].sort()).toEqual([201, 409])
  })

  it("refuses a sign-up from another site and a sign-out without an origin", async () => {
    const signup = await send<Failure>(
      env,
      "POST",
      "/auth/signup",
      { name: "A", email: "csrf@example.com", password: "long enough pw" },
      { headers: { ...fresh(), Origin: "https://evil.example" } }
    )
    const logout = await send<Failure>(
      env,
      "POST",
      "/auth/logout",
      {},
      { headers: { Origin: "" } }
    )
    expect(signup.status).toBe(403)
    expect(logout.status).toBe(403)
  })

  it("accepts a browser that says the request is same-origin, even without Origin", async () => {
    const res = await send<{ ok: boolean }>(
      env,
      "POST",
      "/auth/logout",
      {},
      { headers: { Origin: "", "Sec-Fetch-Site": "same-origin" } }
    )
    expect(res.status).toBe(200)
  })

  it("limits sign-ups from one address, with a wait time", async () => {
    const headers = fresh()
    let last: Awaited<ReturnType<typeof signUp>> | undefined
    for (let n = 0; n < 11; n++) {
      last = await signUp(`burst${n}@example.com`, headers)
    }
    expect(last?.status).toBe(429)
    expect(Number(last?.headers.get("Retry-After"))).toBeGreaterThan(0)
  })

  it("does not give a successful sign-in its attempt back", async () => {
    await signUp("norefund@example.com")
    const headers = fresh()
    for (let n = 0; n < 20; n++) {
      const res = await sendFrom(headers, "/auth/login", {
        email: "norefund@example.com",
        password: "correct horse battery",
      })
      expect(res.status).toBe(200)
    }
    const next = await sendFrom(headers, "/auth/login", {
      email: "norefund@example.com",
      password: "correct horse battery",
    })
    expect(next.status).toBe(429)
  })

  it("refuses over-long names and passwords", async () => {
    const longName = await sendFrom(fresh(), "/auth/signup", {
      name: "n".repeat(61),
      email: "long1@example.com",
      password: "long enough pw",
    })
    const longPassword = await sendFrom(fresh(), "/auth/signup", {
      name: "A",
      email: "long2@example.com",
      password: "p".repeat(129),
    })
    expect(longName.status).toBe(400)
    expect(longPassword.status).toBe(400)
  })

  it("refuses a request body that is far too large", async () => {
    const res = await sendFrom(fresh(), "/auth/login", {
      email: "a@example.com",
      password: "x".repeat(10_000),
    })
    expect(res.status).toBe(413)
  })

  it("clears the cookie of a session that has expired", async () => {
    const res = await signUp("clear@example.com")
    await env.DB.prepare("UPDATE sessions SET expires_at = ?")
      .bind("2000-01-01T00:00:00.000Z")
      .run()
    const me = await api<MeResponse>(env, "/auth/me", {
      cookie: cookieFrom(res),
    })
    expect(me.body.user).toBeNull()
    expect(me.headers.get("Set-Cookie")).toMatch(/Max-Age=0|Expires=/i)
  })

  it("moves a session forward once a day, and not more often", async () => {
    const res = await signUp("slide@example.com")
    const cookie = cookieFrom(res)
    const fresh1 = await api<MeResponse>(env, "/auth/me", { cookie })
    expect(fresh1.headers.get("Set-Cookie")).toBeNull()

    const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString()
    await env.DB.prepare(
      "UPDATE sessions SET refreshed_at = ?, expires_at = ? WHERE user_id = (SELECT id FROM users WHERE email = ?)"
    )
      .bind(
        old,
        new Date(Date.now() + 60_000).toISOString(),
        "slide@example.com"
      )
      .run()
    const renewed = await api<MeResponse>(env, "/auth/me", { cookie })
    expect(renewed.body.user?.email).toBe("slide@example.com")
    expect(renewed.headers.get("Set-Cookie")).toMatch(/Max-Age=2592000/)

    const row = await env.DB.prepare(
      "SELECT expires_at FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = ?)"
    )
      .bind("slide@example.com")
      .first<{ expires_at: string }>()
    expect(new Date(row?.expires_at ?? 0).getTime()).toBeGreaterThan(
      Date.now() + 29 * 24 * 60 * 60 * 1000
    )
  })
})
