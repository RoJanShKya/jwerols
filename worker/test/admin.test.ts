import { beforeAll, describe, expect, it } from "vitest"

import type {
  AdminMeResponse,
  AuthResponse,
  MeResponse,
} from "../../shared/api"
import { api, cookieFrom, send, startTestEnv } from "./harness"

// The role guard for /api/admin/* (docs/SECURITY.md §4, §10): signed out is
// refused, a customer is refused on every method and path, an admin gets in,
// and the role is read from the database each time (never from the request).

let env: Env
beforeAll(async () => {
  ;({ env } = await startTestEnv())
})

type Failure = { error: string }

let nextAddress = 1
const fresh = () => ({ "CF-Connecting-IP": `198.51.100.${nextAddress++}` })

/** Signs up a new customer and returns their session cookie. */
async function customer(email: string, extra: Record<string, unknown> = {}) {
  const res = await send<AuthResponse & Failure>(
    env,
    "POST",
    "/auth/signup",
    { name: "Test Person", email, password: "correct horse battery", ...extra },
    { headers: fresh() }
  )
  expect(res.status).toBe(201)
  return { cookie: cookieFrom(res), id: res.body.user.id }
}

const setRole = (email: string, role: string) =>
  env.DB.prepare("UPDATE users SET role = ? WHERE email = ?")
    .bind(role, email)
    .run()

describe("the admin guard", () => {
  it("refuses someone who is signed out with a 401", async () => {
    const res = await api<Failure>(env, "/admin/me")
    expect(res.status).toBe(401)
    expect(res.body.error).toMatch(/sign in/i)
  })

  it("refuses a customer with a 403 on every method and path", async () => {
    const { cookie } = await customer("sita@example.com")

    const get = await api<Failure>(env, "/admin/me", { cookie })
    expect(get.status).toBe(403)
    expect(get.body.error).toBe("Your account can't use this part of the site.")

    // The guard covers the whole prefix, including paths that don't exist
    // yet and every method, so a future route can't be left open.
    for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) {
      const res = await send<Failure>(
        env,
        method,
        "/admin/anything",
        {},
        {
          cookie,
        }
      )
      expect(res.status, method).toBe(403)
    }
    const unknown = await api<Failure>(env, "/admin/anything/at/all", {
      cookie,
    })
    expect(unknown.status).toBe(403)
  })

  it("lets an admin in and says who they are", async () => {
    const { cookie } = await customer("owner@example.com")
    await setRole("owner@example.com", "admin")

    const res = await api<AdminMeResponse>(env, "/admin/me", { cookie })
    expect(res.status).toBe(200)
    expect(res.body.user).toMatchObject({
      email: "owner@example.com",
      role: "admin",
    })
    expect(res.headers.get("Cache-Control")).toBe("private, no-store")

    // Past the guard, an unknown admin path is an ordinary JSON 404.
    const missing = await api<Failure>(env, "/admin/nothing-here", { cookie })
    expect(missing.status).toBe(404)
  })

  it("reads the role from the database on every request", async () => {
    const { cookie } = await customer("later@example.com")
    expect((await api(env, "/admin/me", { cookie })).status).toBe(403)

    // Promoted: the same session works, no new sign-in needed.
    await setRole("later@example.com", "admin")
    expect((await api(env, "/admin/me", { cookie })).status).toBe(200)

    // Demoted: access ends immediately, even with the same cookie.
    await setRole("later@example.com", "customer")
    expect((await api(env, "/admin/me", { cookie })).status).toBe(403)
  })

  it("keeps the existing cross-site protection on top of the guard", async () => {
    const { cookie } = await customer("csrf@example.com")
    await setRole("csrf@example.com", "admin")
    const res = await send<Failure>(
      env,
      "POST",
      "/admin/anything",
      {},
      {
        cookie,
        headers: { Origin: "https://evil.test" },
      }
    )
    expect(res.status).toBe(403)
    expect(res.body.error).toMatch(/own pages/i)
  })
})

describe("roles on accounts", () => {
  it("makes every new account a customer, and tells the app", async () => {
    const { cookie } = await customer("new@example.com")
    const me = await api<MeResponse>(env, "/auth/me", { cookie })
    expect(me.body.user).toMatchObject({ role: "customer" })
  })

  it("ignores a role sent with the sign-up form", async () => {
    const { cookie } = await customer("sneaky@example.com", { role: "admin" })
    const me = await api<MeResponse>(env, "/auth/me", { cookie })
    expect(me.body.user?.role).toBe("customer")
    expect((await api(env, "/admin/me", { cookie })).status).toBe(403)
  })

  it("reports the role at sign-in", async () => {
    await customer("login@example.com")
    await setRole("login@example.com", "admin")
    const res = await send<AuthResponse & Failure>(
      env,
      "POST",
      "/auth/login",
      { email: "login@example.com", password: "correct horse battery" },
      { headers: fresh() }
    )
    expect(res.status).toBe(200)
    expect(res.body.user.role).toBe("admin")
  })

  it("only allows the known roles in the database", async () => {
    await customer("badrole@example.com")
    await expect(setRole("badrole@example.com", "owner")).rejects.toThrow(
      /CHECK/i
    )
  })
})
