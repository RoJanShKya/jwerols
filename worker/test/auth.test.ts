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
