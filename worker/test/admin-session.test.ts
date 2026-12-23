import { beforeAll, describe, expect, it } from "vitest"

import type {
  ApiError,
  AuthResponse,
  MeResponse,
  ReauthResponse,
} from "../../shared/api"
import { api, cookieFrom, send, startTestEnv } from "./harness"

// Admin sessions (AD1-4, D12): they end 12 hours after sign-in whatever the
// admin does, and the risky admin actions need the password typed again in
// the last 10 minutes.

let env: Env
beforeAll(async () => {
  ;({ env } = await startTestEnv())
})

type Failure = ApiError

let nextAddress = 1
const fresh = () => ({ "CF-Connecting-IP": `203.0.113.${nextAddress++}` })
const PASSWORD = "correct horse battery"
const MINUTE = 60_000
const HOUR = 60 * MINUTE

async function signUp(email: string) {
  const res = await send<AuthResponse>(
    env,
    "POST",
    "/auth/signup",
    { name: "Test Person", email, password: PASSWORD },
    { headers: fresh() }
  )
  expect(res.status).toBe(201)
  return { cookie: cookieFrom(res), id: res.body.user.id }
}

async function makeAdmin(email: string) {
  const account = await signUp(email)
  await env.DB.prepare("UPDATE users SET role = 'admin' WHERE email = ?")
    .bind(email)
    .run()
  return account
}

/** Moves a person's sign-in back in time, as if it happened `ago` ms ago. */
const ageSession = (userId: string, ago: number, reauthedAgo?: number) =>
  env.DB.prepare(
    "UPDATE sessions SET created_at = ?, reauthed_at = ? WHERE user_id = ?"
  )
    .bind(
      new Date(Date.now() - ago).toISOString(),
      reauthedAgo === undefined
        ? null
        : new Date(Date.now() - reauthedAgo).toISOString(),
      userId
    )
    .run()

const invite = (cookie: string, email: string) =>
  send<Failure>(
    env,
    "POST",
    "/admin/admins",
    { name: "New Admin", email },
    { cookie }
  )

const reauth = (cookie: string, password: string) =>
  send<ReauthResponse & Failure>(
    env,
    "POST",
    "/admin/reauth",
    { password },
    { cookie }
  )

describe("admin sessions end after 12 hours", () => {
  it("keeps an admin signed in for 11 hours and ends it after 12", async () => {
    const admin = await makeAdmin("long.day@example.com")
    await ageSession(admin.id, 11 * HOUR)
    expect((await api(env, "/admin/me", { cookie: admin.cookie })).status).toBe(
      200
    )
    await ageSession(admin.id, 12 * HOUR + MINUTE)
    const ended = await api<Failure>(env, "/admin/me", { cookie: admin.cookie })
    expect(ended.status).toBe(401)
    // And "who am I" agrees: they are signed out, not half signed in.
    expect(
      (await api<MeResponse>(env, "/auth/me", { cookie: admin.cookie })).body
        .user
    ).toBeNull()
  })

  it("isn't extended by using the site", async () => {
    const admin = await makeAdmin("busy.admin@example.com")
    // Old enough for the sliding refresh to run, and 11 hours into the 12.
    await env.DB.prepare(
      "UPDATE sessions SET created_at = ?, refreshed_at = ? WHERE user_id = ?"
    )
      .bind(
        new Date(Date.now() - 11 * HOUR).toISOString(),
        new Date(Date.now() - 2 * 24 * HOUR).toISOString(),
        admin.id
      )
      .run()
    expect((await api(env, "/admin/me", { cookie: admin.cookie })).status).toBe(
      200
    )
    // The refresh ran (the 30 day expiry moved) but the 12 hours did not.
    await ageSession(admin.id, 13 * HOUR)
    expect((await api(env, "/admin/me", { cookie: admin.cookie })).status).toBe(
      401
    )
  })

  it("leaves a customer's 30 day session alone", async () => {
    const customer = await signUp("customer.long@example.com")
    await ageSession(customer.id, 20 * 24 * HOUR)
    expect(
      (await api<MeResponse>(env, "/auth/me", { cookie: customer.cookie })).body
        .user
    ).not.toBeNull()
  })

  it("lets an admin sign in again after it ends", async () => {
    const admin = await makeAdmin("again.admin@example.com")
    await ageSession(admin.id, 13 * HOUR)
    const login = await send<AuthResponse>(
      env,
      "POST",
      "/auth/login",
      { email: "again.admin@example.com", password: PASSWORD },
      { headers: fresh() }
    )
    expect(login.status).toBe(200)
    expect(
      (await api(env, "/admin/me", { cookie: cookieFrom(login) })).status
    ).toBe(200)
  })
})

describe("risky actions need the password again", () => {
  it("lets a fresh sign-in do them without asking again", async () => {
    const admin = await makeAdmin("fresh.signin@example.com")
    expect((await invite(admin.cookie, "ok.fresh@example.com")).status).toBe(
      201
    )
  })

  it("asks after 10 minutes, with a code the app can act on", async () => {
    const admin = await makeAdmin("stale.signin@example.com")
    await ageSession(admin.id, 11 * MINUTE)
    const res = await invite(admin.cookie, "needs.reauth@example.com")
    expect(res.status).toBe(403)
    expect(res.body).toEqual({
      error: "Confirm your password to continue.",
      code: "reauth_required",
    })
    // Nothing was created.
    const made = await env.DB.prepare(
      "SELECT 1 AS found FROM users WHERE email = 'needs.reauth@example.com'"
    ).first()
    expect(made).toBeNull()
  })

  it("covers every admin account action, and not the read-only ones", async () => {
    const admin = await makeAdmin("every.route@example.com")
    const other = await makeAdmin("every.target@example.com")
    await ageSession(admin.id, 30 * MINUTE)
    const risky: ["POST" | "PATCH", string, unknown][] = [
      ["POST", "/admin/admins", { name: "X", email: "x.route@example.com" }],
      ["PATCH", `/admin/users/${other.id}/role`, { role: "customer" }],
      ["POST", `/admin/users/${other.id}/deactivate`, {}],
      ["POST", `/admin/users/${other.id}/reactivate`, {}],
      ["POST", `/admin/users/${other.id}/temporary-password`, {}],
    ]
    for (const [method, path, body] of risky) {
      const res = await send<Failure>(env, method, path, body, {
        cookie: admin.cookie,
      })
      expect(res.status, `${method} ${path}`).toBe(403)
      expect(res.body.code, `${method} ${path}`).toBe("reauth_required")
    }
    // Looking is not risky.
    expect(
      (await api(env, "/admin/admins", { cookie: admin.cookie })).status
    ).toBe(200)
    expect((await api(env, "/admin/me", { cookie: admin.cookie })).status).toBe(
      200
    )
  })

  it("unlocks them for 10 minutes after the password is typed again", async () => {
    const admin = await makeAdmin("unlock.me@example.com")
    await ageSession(admin.id, 2 * HOUR)

    const wrong = await reauth(admin.cookie, "not the password")
    expect(wrong.status).toBe(400)
    expect(wrong.body.error).toMatch(/isn't your password/i)
    expect(
      (await invite(admin.cookie, "still.locked@example.com")).status
    ).toBe(403)

    const ok = await reauth(admin.cookie, PASSWORD)
    expect(ok.status).toBe(200)
    const minutes = (new Date(ok.body.until).getTime() - Date.now()) / MINUTE
    expect(minutes).toBeGreaterThan(9.9)
    expect(minutes).toBeLessThan(10.1)
    expect(
      (await invite(admin.cookie, "now.unlocked@example.com")).status
    ).toBe(201)

    // 11 minutes later it locks again.
    await ageSession(admin.id, 2 * HOUR, 11 * MINUTE)
    expect(
      (await invite(admin.cookie, "locked.again@example.com")).status
    ).toBe(403)
  })

  it("unlocks only the session that typed the password", async () => {
    const admin = await makeAdmin("two.sessions@example.com")
    const other = cookieFrom(
      await send<AuthResponse>(
        env,
        "POST",
        "/auth/login",
        { email: "two.sessions@example.com", password: PASSWORD },
        { headers: fresh() }
      )
    )
    // Both are old; only the first types the password.
    await ageSession(admin.id, 2 * HOUR)
    expect((await reauth(admin.cookie, PASSWORD)).status).toBe(200)
    expect((await invite(admin.cookie, "first.ok@example.com")).status).toBe(
      201
    )
    expect((await invite(other, "second.locked@example.com")).status).toBe(403)
  })

  it("limits password guesses and refuses people who aren't admins", async () => {
    const admin = await makeAdmin("guess.limit@example.com")
    let last
    for (let i = 0; i < 11; i++) {
      last = await reauth(admin.cookie, `wrong guess ${i}`)
    }
    expect(last?.status).toBe(429)
    expect(Number(last?.headers.get("Retry-After"))).toBeGreaterThan(0)

    const customer = await signUp("not.admin@example.com")
    expect((await reauth(customer.cookie, PASSWORD)).status).toBe(403)
    expect(
      (
        await send<Failure>(env, "POST", "/admin/reauth", {
          password: PASSWORD,
        })
      ).status
    ).toBe(401)
  })
})
