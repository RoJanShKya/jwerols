import { beforeAll, describe, expect, it } from "vitest"

import type {
  AdminMeResponse,
  AuthResponse,
  ConfigResponse,
} from "../../shared/api"
import { api, cookieFrom, send, startTestEnv } from "./harness"

// Demo sign-ins (docs/WORKFLOW.md §9, docs/SECURITY.md): invisible unless
// DEMO_MODE is on, and the accounts can't be signed in to with a password.

let env: Env
let demoEnv: Env
beforeAll(async () => {
  ;({ env } = await startTestEnv())
  demoEnv = { ...env, DEMO_MODE: "true" }
})

type Failure = { error: string }

describe("with DEMO_MODE off (production, tests)", () => {
  it("answers 404 for every role, and creates nothing", async () => {
    for (const role of ["admin", "customer"]) {
      const res = await send<Failure>(env, "POST", "/auth/demo", { role })
      expect(res.status).toBe(404)
      expect(res.headers.get("Set-Cookie")).toBeNull()
    }
    const row = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM users WHERE id LIKE 'demo-%'"
    ).first<{ n: number }>()
    expect(row?.n).toBe(0)
  })

  it.each(["false", "", "0", "no", "1", "yes", "TRUE-ish"])(
    "treats DEMO_MODE=%j as off",
    async (value) => {
      const res = await send<Failure>(
        { ...env, DEMO_MODE: value },
        "POST",
        "/auth/demo",
        { role: "admin" }
      )
      expect(res.status).toBe(404)
    }
  )

  it("stays off in production even if DEMO_MODE is true by mistake", async () => {
    const wrong = { ...env, ENVIRONMENT: "production", DEMO_MODE: "true" }
    const res = await send<Failure>(wrong, "POST", "/auth/demo", {
      role: "admin",
    })
    expect(res.status).toBe(404)
    expect(res.headers.get("Set-Cookie")).toBeNull()
    expect((await api<ConfigResponse>(wrong, "/config")).body.demoMode).toBe(
      false
    )
  })

  it("reports demoMode false", async () => {
    const res = await api<ConfigResponse>(env, "/config")
    expect(res.body).toEqual({ demoMode: false })
  })
})

describe("with DEMO_MODE on", () => {
  it("reports demoMode true", async () => {
    const res = await api<ConfigResponse>(demoEnv, "/config")
    expect(res.body).toEqual({ demoMode: true })
  })

  it("signs in as the demo admin, who reaches /api/admin", async () => {
    const res = await send<AuthResponse>(demoEnv, "POST", "/auth/demo", {
      role: "admin",
    })
    expect(res.status).toBe(200)
    expect(res.body.user.role).toBe("admin")
    expect(res.body.user.mustChangePassword).toBe(false)
    const me = await api<AdminMeResponse>(demoEnv, "/admin/me", {
      cookie: cookieFrom(res),
    })
    expect(me.status).toBe(200)
  })

  it("signs in as the demo customer, who is kept out of /api/admin", async () => {
    const res = await send<AuthResponse>(demoEnv, "POST", "/auth/demo", {
      role: "customer",
    })
    expect(res.body.user.role).toBe("customer")
    const me = await api<Failure>(demoEnv, "/admin/me", {
      cookie: cookieFrom(res),
    })
    expect(me.status).toBe(403)
  })

  it("is repeatable and restores the role and an off switch", async () => {
    await env.DB.prepare(
      "UPDATE users SET role = 'customer', disabled_at = '2026-01-01T00:00:00.000Z' WHERE id = 'demo-admin'"
    ).run()
    const res = await send<AuthResponse>(demoEnv, "POST", "/auth/demo", {
      role: "admin",
    })
    expect(res.status).toBe(200)
    expect(res.body.user.role).toBe("admin")
  })

  it("refuses unknown roles", async () => {
    const res = await send<Failure>(demoEnv, "POST", "/auth/demo", {
      role: "owner",
    })
    expect(res.status).toBe(400)
  })

  it("can't be signed in to with a password", async () => {
    await send(demoEnv, "POST", "/auth/demo", { role: "admin" })
    for (const password of ["", "demo", "password", "demo-admin"]) {
      const res = await send<Failure>(env, "POST", "/auth/login", {
        email: "demo-admin@demo.test",
        password: password || "x".repeat(8),
      })
      expect(res.status).toBe(401)
    }
  })

  it("answers 503 with no session when the demo address is already taken", async () => {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sessions WHERE user_id LIKE 'demo-%'"),
      env.DB.prepare("DELETE FROM users WHERE id LIKE 'demo-%'"),
      env.DB.prepare(
        `INSERT INTO users (id, email, name, password_hash, password_salt, password_iterations)
         VALUES ('someone', 'demo-customer@demo.test', 'Someone', 'x', 'x', 1)`
      ),
    ])
    const res = await send<Failure>(demoEnv, "POST", "/auth/demo", {
      role: "customer",
    })
    expect(res.status).toBe(503)
    expect(res.headers.get("Set-Cookie")).toBeNull()
    await env.DB.prepare("DELETE FROM users WHERE id = 'someone'").run()
  })
})
