import { beforeAll, describe, expect, it } from "vitest"

import type { AccountProfile, AuthResponse } from "../../shared/api"
import { api, cookieFrom, send, startTestEnv } from "./harness"

let env: Env
beforeAll(async () => {
  ;({ env } = await startTestEnv())
})

type Failure = { error: string }

let nextAddress = 100
async function signUp(email: string, name = "Sita Rai") {
  const res = await send<AuthResponse>(
    env,
    "POST",
    "/auth/signup",
    { name, email, password: "correct horse battery" },
    { headers: { "CF-Connecting-IP": `198.51.100.${nextAddress++}` } }
  )
  return { id: res.body.user.id, cookie: cookieFrom(res) }
}

describe("GET /account/profile", () => {
  it("needs a signed-in person", async () => {
    const res = await api<Failure>(env, "/account/profile")
    expect(res.status).toBe(401)
    expect(res.headers.get("Cache-Control")).toBe("private, no-store")
  })

  it("returns the person's own profile and no password data", async () => {
    const { id, cookie } = await signUp("profile@example.com")
    const res = await api<AccountProfile>(env, "/account/profile", { cookie })
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({
      id,
      name: "Sita Rai",
      email: "profile@example.com",
      googleLinked: false,
    })
    expect(Number.isNaN(Date.parse(res.body.createdAt))).toBe(false)
    expect(JSON.stringify(res.body)).not.toMatch(/password|salt|hash/i)
  })

  it("says when a Google account is connected", async () => {
    const { id, cookie } = await signUp("linked@example.com")
    await env.DB.prepare(
      "INSERT INTO oauth_identities (provider, subject, user_id) VALUES ('google', 'sub-account-1', ?)"
    )
      .bind(id)
      .run()
    const res = await api<AccountProfile>(env, "/account/profile", { cookie })
    expect(res.body.googleLinked).toBe(true)
  })
})

describe("PATCH /account/profile", () => {
  it("needs a signed-in person", async () => {
    const res = await send<Failure>(env, "PATCH", "/account/profile", {
      name: "Nobody",
    })
    expect(res.status).toBe(401)
  })

  it("renames the person and trims the name", async () => {
    const { cookie } = await signUp("rename@example.com")
    const res = await send<AccountProfile>(
      env,
      "PATCH",
      "/account/profile",
      { name: "  Sita Gurung  " },
      { cookie }
    )
    expect(res.status).toBe(200)
    expect(res.body.name).toBe("Sita Gurung")
    const again = await api<AccountProfile>(env, "/account/profile", {
      cookie,
    })
    expect(again.body.name).toBe("Sita Gurung")
  })

  it("only changes the signed-in person, whatever the body says", async () => {
    const mine = await signUp("mine@example.com", "Mine")
    const other = await signUp("other@example.com", "Other")
    await send(
      env,
      "PATCH",
      "/account/profile",
      { name: "Renamed", id: other.id, email: "x@example.com" },
      { cookie: mine.cookie }
    )
    const theirs = await api<AccountProfile>(env, "/account/profile", {
      cookie: other.cookie,
    })
    expect(theirs.body).toMatchObject({
      name: "Other",
      email: "other@example.com",
    })
    const me = await api<AccountProfile>(env, "/account/profile", {
      cookie: mine.cookie,
    })
    expect(me.body.email).toBe("mine@example.com")
  })

  it("refuses an empty or too long name", async () => {
    const { cookie } = await signUp("badname@example.com")
    for (const name of ["", "   ", "x".repeat(61)]) {
      const res = await send<Failure>(
        env,
        "PATCH",
        "/account/profile",
        { name },
        { cookie }
      )
      expect(res.status).toBe(400)
    }
  })

  it("refuses a request from another site (rename)", async () => {
    const { cookie } = await signUp("csrf@example.com")
    const res = await send<Failure>(
      env,
      "PATCH",
      "/account/profile",
      { name: "Evil" },
      { cookie, headers: { Origin: "https://evil.test" } }
    )
    expect(res.status).toBe(403)
  })
})
