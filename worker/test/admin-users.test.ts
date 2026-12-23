import { beforeAll, describe, expect, it } from "vitest"

import type {
  AdminAccountResponse,
  AdminListResponse,
  AuthResponse,
  MeResponse,
  TemporaryPasswordResponse,
} from "../../shared/api"
import {
  actorCanAct,
  anotherAdminCanAct,
  deactivateStatement,
  roleChangeStatement,
} from "../routes/admin-users"
import { api, cookieFrom, send, startTestEnv } from "./harness"

// Managing admin accounts (AD1-3): invites, temporary passwords, role changes,
// turning accounts off and on, and the "always one active admin" rule.

let env: Env
beforeAll(async () => {
  ;({ env } = await startTestEnv())
})

type Failure = { error: string }

let nextAddress = 1
const fresh = () => ({ "CF-Connecting-IP": `192.0.2.${nextAddress++}` })
const PASSWORD = "correct horse battery"

async function signUp(email: string) {
  const res = await send<AuthResponse & Failure>(
    env,
    "POST",
    "/auth/signup",
    { name: "Test Person", email, password: PASSWORD },
    { headers: fresh() }
  )
  expect(res.status).toBe(201)
  return { cookie: cookieFrom(res), id: res.body.user.id }
}

const setRole = (email: string, role: string) =>
  env.DB.prepare("UPDATE users SET role = ? WHERE email = ?")
    .bind(role, email)
    .run()

/** A signed-in admin (made directly in the database, like the script does). */
async function makeAdmin(email: string) {
  const account = await signUp(email)
  await setRole(email, "admin")
  return account
}

async function logIn(email: string, password: string) {
  return send<AuthResponse & Failure>(
    env,
    "POST",
    "/auth/login",
    { email, password },
    { headers: fresh() }
  )
}

const invite = (cookie: string, email: string, name = "New Admin") =>
  send<TemporaryPasswordResponse & Failure>(
    env,
    "POST",
    "/admin/admins",
    { name, email },
    { cookie }
  )

const auditFor = (entityId: string) =>
  env.DB.prepare(
    "SELECT actor_id, action, before_json, after_json FROM audit_log WHERE entity_id = ? ORDER BY at, rowid"
  )
    .bind(entityId)
    .all<{
      actor_id: string
      action: string
      before_json: string | null
      after_json: string | null
    }>()
    .then((r) => r.results)

describe("who may use these routes", () => {
  it("refuses signed-out people and customers on every route", async () => {
    const { cookie, id } = await signUp("plain.customer@example.com")
    const routes: ["GET" | "POST" | "PATCH", string, unknown][] = [
      ["GET", "/admin/admins", undefined],
      ["POST", "/admin/admins", { name: "X", email: "x@example.com" }],
      ["PATCH", `/admin/users/${id}/role`, { role: "admin" }],
      ["POST", `/admin/users/${id}/deactivate`, {}],
      ["POST", `/admin/users/${id}/reactivate`, {}],
      ["POST", `/admin/users/${id}/temporary-password`, {}],
    ]
    for (const [method, path, body] of routes) {
      const asCustomer =
        method === "GET"
          ? await api<Failure>(env, path, { cookie })
          : await send<Failure>(env, method, path, body, { cookie })
      expect(asCustomer.status, `${method} ${path}`).toBe(403)
      const signedOut =
        method === "GET"
          ? await api<Failure>(env, path)
          : await send<Failure>(env, method, path, body)
      expect(signedOut.status, `${method} ${path}`).toBe(401)
    }
    // Nothing was changed by the refused attempts.
    const me = await api<MeResponse>(env, "/auth/me", { cookie })
    expect(me.body.user?.role).toBe("customer")
  })
})

describe("inviting an admin", () => {
  it("creates a new admin with a temporary password, shown once", async () => {
    const owner = await makeAdmin("owner.invite@example.com")
    const res = await invite(owner.cookie, "Helper@Example.com", "Hari Gurung")
    expect(res.status).toBe(201)

    // Readable characters only: no 0 O 1 l I.
    expect(res.body.temporaryPassword).toMatch(
      /^[abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/
    )
    expect(res.body.admin).toMatchObject({
      name: "Hari Gurung",
      email: "helper@example.com",
      role: "admin",
      disabledAt: null,
      passwordPending: true,
    })
    const hours =
      (new Date(res.body.admin.passwordExpiresAt ?? "").getTime() -
        Date.now()) /
      3_600_000
    expect(hours).toBeGreaterThan(71.9)
    expect(hours).toBeLessThan(72.1)

    // Only a hash is stored, and the record doesn't hold the password.
    const stored = await env.DB.prepare(
      "SELECT password_hash FROM users WHERE email = 'helper@example.com'"
    ).first<{ password_hash: string }>()
    expect(stored?.password_hash).not.toContain(res.body.temporaryPassword)
    const audit = await auditFor(res.body.admin.id)
    expect(audit).toEqual([
      {
        actor_id: owner.id,
        action: "admin.invite",
        before_json: null,
        after_json: '{"role":"admin"}',
      },
    ])
    expect(JSON.stringify(audit)).not.toContain(res.body.temporaryPassword)

    const list = await api<AdminListResponse>(env, "/admin/admins", {
      cookie: owner.cookie,
    })
    expect(list.body.admins.map((a) => a.email)).toEqual(
      expect.arrayContaining(["owner.invite@example.com", "helper@example.com"])
    )
  })

  it("refuses an email that already has an account", async () => {
    const owner = await makeAdmin("owner.dupe@example.com")
    await signUp("taken@example.com")
    const res = await invite(owner.cookie, "Taken@example.com")
    expect(res.status).toBe(409)
    expect(res.body.error).toMatch(/already has an account/i)
    // The customer was not promoted behind their back.
    const row = await env.DB.prepare(
      "SELECT role FROM users WHERE email = 'taken@example.com'"
    ).first<{ role: string }>()
    expect(row?.role).toBe("customer")
  })

  it("checks the name and email", async () => {
    const owner = await makeAdmin("owner.valid@example.com")
    expect((await invite(owner.cookie, "not-an-email")).status).toBe(400)
    expect((await invite(owner.cookie, "ok@example.com", "  ")).status).toBe(
      400
    )
  })

  it("limits how many temporary passwords one admin can make", async () => {
    const owner = await makeAdmin("owner.limit@example.com")
    let last: Awaited<ReturnType<typeof invite>> | undefined
    for (let i = 0; i < 21; i++) {
      last = await invite(owner.cookie, `bulk${i}@example.com`)
    }
    expect(last?.status).toBe(429)
    expect(Number(last?.headers.get("Retry-After"))).toBeGreaterThan(0)
  })
})

describe("the temporary password", () => {
  it("only opens 'who am I' and 'change password' until it is changed", async () => {
    const owner = await makeAdmin("owner.temp@example.com")
    const made = await invite(owner.cookie, "newbie@example.com")
    const temp = made.body.temporaryPassword

    const login = await logIn("newbie@example.com", temp)
    expect(login.status).toBe(200)
    expect(login.body.user).toMatchObject({
      role: "admin",
      mustChangePassword: true,
    })
    const cookie = cookieFrom(login)

    const me = await api<MeResponse>(env, "/auth/me", { cookie })
    expect(me.body.user?.mustChangePassword).toBe(true)
    const blocked = await api<Failure>(env, "/admin/me", { cookie })
    expect(blocked.status).toBe(403)
    expect(blocked.body.error).toBe("Choose a new password first.")
    expect((await api(env, "/admin/admins", { cookie })).status).toBe(403)

    // Wrong current password, and a new one that is the same, are refused.
    const wrong = await send<Failure>(
      env,
      "POST",
      "/auth/password",
      { currentPassword: "not it at all", newPassword: "a brand new password" },
      { cookie }
    )
    expect(wrong.status).toBe(400)
    const same = await send<Failure>(
      env,
      "POST",
      "/auth/password",
      { currentPassword: temp, newPassword: temp },
      { cookie }
    )
    expect(same.status).toBe(400)

    const changed = await send(
      env,
      "POST",
      "/auth/password",
      { currentPassword: temp, newPassword: "a brand new password" },
      { cookie }
    )
    expect(changed.status).toBe(200)
    expect((await api(env, "/admin/me", { cookie })).status).toBe(200)

    // The temporary one no longer works; the new one does.
    expect((await logIn("newbie@example.com", temp)).status).toBe(401)
    const again = await logIn("newbie@example.com", "a brand new password")
    expect(again.status).toBe(200)
    expect(again.body.user.mustChangePassword).toBe(false)

    // The change is on the record, the passwords are not.
    const audit = await auditFor(made.body.admin.id)
    expect(audit.map((a) => a.action)).toEqual([
      "admin.invite",
      "user.password.change",
    ])
    expect(JSON.stringify(audit)).not.toContain("brand new")
  })

  it("ends the person's other sign-ins when they change it", async () => {
    const owner = await makeAdmin("owner.sessions@example.com")
    const made = await invite(owner.cookie, "twodevices@example.com")
    const temp = made.body.temporaryPassword
    const phone = cookieFrom(await logIn("twodevices@example.com", temp))
    const laptop = cookieFrom(await logIn("twodevices@example.com", temp))
    expect(
      (await api<MeResponse>(env, "/auth/me", { cookie: phone })).body.user
    ).not.toBeNull()

    await send(
      env,
      "POST",
      "/auth/password",
      { currentPassword: temp, newPassword: "another new password" },
      { cookie: laptop }
    )
    expect(
      (await api<MeResponse>(env, "/auth/me", { cookie: phone })).body.user
    ).toBeNull()
    expect(
      (await api<MeResponse>(env, "/auth/me", { cookie: laptop })).body.user
    ).not.toBeNull()
  })

  it("stops working after 72 hours, until an admin makes a new one", async () => {
    const owner = await makeAdmin("owner.expire@example.com")
    const made = await invite(owner.cookie, "late@example.com")
    await env.DB.prepare(
      "UPDATE users SET temp_password_expires_at = ? WHERE id = ?"
    )
      .bind(new Date(Date.now() - 1000).toISOString(), made.body.admin.id)
      .run()
    const expired = await logIn("late@example.com", made.body.temporaryPassword)
    expect(expired.status).toBe(403)
    expect(expired.body.error).toMatch(/run out/i)

    const reset = await send<TemporaryPasswordResponse & Failure>(
      env,
      "POST",
      `/admin/users/${made.body.admin.id}/temporary-password`,
      {},
      { cookie: owner.cookie }
    )
    expect(reset.status).toBe(200)
    expect(reset.body.temporaryPassword).not.toBe(made.body.temporaryPassword)
    // The old one is dead, the new one opens the same limited access.
    expect(
      (await logIn("late@example.com", made.body.temporaryPassword)).status
    ).toBe(401)
    const ok = await logIn("late@example.com", reset.body.temporaryPassword)
    expect(ok.status).toBe(200)
    expect(ok.body.user.mustChangePassword).toBe(true)
  })

  it("ends their sessions when an admin resets it, and keeps it off the record", async () => {
    const owner = await makeAdmin("owner.reset@example.com")
    const target = await makeAdmin("resetme@example.com")
    const reset = await send<TemporaryPasswordResponse & Failure>(
      env,
      "POST",
      `/admin/users/${target.id}/temporary-password`,
      {},
      { cookie: owner.cookie }
    )
    expect(reset.status).toBe(200)
    expect(
      (await api(env, "/admin/me", { cookie: target.cookie })).status
    ).toBe(401)
    expect((await auditFor(target.id)).map((a) => a.action)).toContain(
      "admin.password.reset"
    )
    expect(JSON.stringify(await auditFor(target.id))).not.toContain(
      reset.body.temporaryPassword
    )
  })

  it("won't reset your own, or a customer's, password this way", async () => {
    const owner = await makeAdmin("owner.noreset@example.com")
    const customer = await signUp("justcustomer@example.com")
    const self = await send<Failure>(
      env,
      "POST",
      `/admin/users/${owner.id}/temporary-password`,
      {},
      { cookie: owner.cookie }
    )
    expect(self.status).toBe(403)
    const other = await send<Failure>(
      env,
      "POST",
      `/admin/users/${customer.id}/temporary-password`,
      {},
      { cookie: owner.cookie }
    )
    expect(other.status).toBe(404)
  })

  it("rate limits password changes", async () => {
    const person = await signUp("guesser@example.com")
    let last
    for (let i = 0; i < 11; i++) {
      last = await send<Failure>(
        env,
        "POST",
        "/auth/password",
        {
          currentPassword: `wrong guess ${i}`,
          newPassword: "some new password",
        },
        { cookie: person.cookie }
      )
    }
    expect(last?.status).toBe(429)
    expect(Number(last?.headers.get("Retry-After"))).toBeGreaterThan(0)
  })

  it("needs a signed-in person to change a password", async () => {
    const res = await send<Failure>(env, "POST", "/auth/password", {
      currentPassword: PASSWORD,
      newPassword: "some new password",
    })
    expect(res.status).toBe(401)
  })
})

describe("changing a role", () => {
  it("promotes a customer and ends their old sign-ins, on the record", async () => {
    const owner = await makeAdmin("owner.promote@example.com")
    const person = await signUp("promoteme@example.com")

    const res = await send<AdminAccountResponse & Failure>(
      env,
      "PATCH",
      `/admin/users/${person.id}/role`,
      { role: "admin" },
      { cookie: owner.cookie }
    )
    expect(res.status).toBe(200)
    expect(res.body.admin.role).toBe("admin")
    // Their old session ended; signing in again gives the new role.
    expect(
      (await api<MeResponse>(env, "/auth/me", { cookie: person.cookie })).body
        .user
    ).toBeNull()
    expect(
      (await logIn("promoteme@example.com", PASSWORD)).body.user.role
    ).toBe("admin")

    const [row] = await auditFor(person.id)
    expect(row).toEqual({
      actor_id: owner.id,
      action: "user.role.set",
      before_json: '{"role":"customer"}',
      after_json: '{"role":"admin"}',
    })
  })

  it("lowers an admin to a customer", async () => {
    const owner = await makeAdmin("owner.demote@example.com")
    const other = await makeAdmin("demoteme@example.com")
    const res = await send<AdminAccountResponse>(
      env,
      "PATCH",
      `/admin/users/${other.id}/role`,
      { role: "customer" },
      { cookie: owner.cookie }
    )
    expect(res.status).toBe(200)
    expect((await api(env, "/admin/me", { cookie: other.cookie })).status).toBe(
      401
    )
    expect((await logIn("demoteme@example.com", PASSWORD)).body.user.role).toBe(
      "customer"
    )
  })

  it("does nothing, and records nothing, when the role is already that", async () => {
    const owner = await makeAdmin("owner.same@example.com")
    const person = await signUp("already@example.com")
    const res = await send<AdminAccountResponse>(
      env,
      "PATCH",
      `/admin/users/${person.id}/role`,
      { role: "customer" },
      { cookie: owner.cookie }
    )
    expect(res.status).toBe(200)
    expect(await auditFor(person.id)).toHaveLength(0)
    expect(
      (await api<MeResponse>(env, "/auth/me", { cookie: person.cookie })).body
        .user
    ).not.toBeNull()
  })

  it("won't let anyone change their own access", async () => {
    const owner = await makeAdmin("owner.self@example.com")
    const res = await send<Failure>(
      env,
      "PATCH",
      `/admin/users/${owner.id}/role`,
      { role: "customer" },
      { cookie: owner.cookie }
    )
    expect(res.status).toBe(403)
    expect(res.body.error).toMatch(/ask another admin/i)
    expect((await api(env, "/admin/me", { cookie: owner.cookie })).status).toBe(
      200
    )
  })

  it("answers 404 for an account that doesn't exist and 400 for a bad role", async () => {
    const owner = await makeAdmin("owner.missing@example.com")
    const person = await signUp("badrole.target@example.com")
    const missing = await send(
      env,
      "PATCH",
      "/admin/users/does-not-exist/role",
      { role: "admin" },
      { cookie: owner.cookie }
    )
    expect(missing.status).toBe(404)
    const bad = await send<Failure>(
      env,
      "PATCH",
      `/admin/users/${person.id}/role`,
      { role: "superuser" },
      { cookie: owner.cookie }
    )
    expect(bad.status).toBe(400)
  })

  it("keeps one active admin when two remove each other at once", async () => {
    const a = await makeAdmin("race.a@example.com")
    const b = await makeAdmin("race.b@example.com")
    // Everyone else is out of the way, so these two are the only admins.
    await env.DB.prepare(
      "UPDATE users SET role = 'customer' WHERE role = 'admin' AND id NOT IN (?, ?)"
    )
      .bind(a.id, b.id)
      .run()

    const [first, second] = await Promise.all([
      send<Failure>(
        env,
        "PATCH",
        `/admin/users/${b.id}/role`,
        { role: "customer" },
        { cookie: a.cookie }
      ),
      send<Failure>(
        env,
        "PATCH",
        `/admin/users/${a.id}/role`,
        { role: "customer" },
        { cookie: b.cookie }
      ),
    ])
    // One wins. The other is refused (signed out by the winner's change, or
    // stopped by the guard): never two successes, never zero admins left.
    const statuses = [first.status, second.status].sort()
    expect(statuses[0]).toBe(200)
    expect([401, 403, 409]).toContain(statuses[1])
    const left = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND disabled_at IS NULL AND must_change_password = 0"
    ).first<{ n: number }>()
    expect(left?.n).toBe(1)
  })
})

describe("turning an admin off and on", () => {
  it("stops their sessions and sign-in at once, and records it", async () => {
    const owner = await makeAdmin("owner.off@example.com")
    const other = await makeAdmin("switchoff@example.com")
    expect((await api(env, "/admin/me", { cookie: other.cookie })).status).toBe(
      200
    )

    const off = await send<AdminAccountResponse & Failure>(
      env,
      "POST",
      `/admin/users/${other.id}/deactivate`,
      {},
      { cookie: owner.cookie }
    )
    expect(off.status).toBe(200)
    expect(off.body.admin.disabledAt).not.toBeNull()
    expect((await api(env, "/admin/me", { cookie: other.cookie })).status).toBe(
      401
    )
    const login = await logIn("switchoff@example.com", PASSWORD)
    expect(login.status).toBe(403)
    expect(login.body.error).toMatch(/turned off/i)
    expect(login.headers.get("Set-Cookie")).toBeNull()

    const on = await send<AdminAccountResponse>(
      env,
      "POST",
      `/admin/users/${other.id}/reactivate`,
      {},
      { cookie: owner.cookie }
    )
    expect(on.status).toBe(200)
    expect(on.body.admin.disabledAt).toBeNull()
    expect((await logIn("switchoff@example.com", PASSWORD)).status).toBe(200)
    expect((await auditFor(other.id)).map((a) => a.action)).toEqual([
      "admin.deactivate",
      "admin.reactivate",
    ])
  })

  it("won't turn off yourself or someone who isn't an admin", async () => {
    const owner = await makeAdmin("owner.noself@example.com")
    const customer = await signUp("notanadmin@example.com")
    const self = await send<Failure>(
      env,
      "POST",
      `/admin/users/${owner.id}/deactivate`,
      {},
      { cookie: owner.cookie }
    )
    expect(self.status).toBe(403)
    const notAdmin = await send<Failure>(
      env,
      "POST",
      `/admin/users/${customer.id}/deactivate`,
      {},
      { cookie: owner.cookie }
    )
    expect(notAdmin.status).toBe(404)
  })

  it("keeps one active admin when two turn each other off at once", async () => {
    const a = await makeAdmin("off.a@example.com")
    const b = await makeAdmin("off.b@example.com")
    await env.DB.prepare(
      "UPDATE users SET disabled_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE role = 'admin' AND id NOT IN (?, ?)"
    )
      .bind(a.id, b.id)
      .run()

    const [first, second] = await Promise.all([
      send<Failure>(
        env,
        "POST",
        `/admin/users/${b.id}/deactivate`,
        {},
        { cookie: a.cookie }
      ),
      send<Failure>(
        env,
        "POST",
        `/admin/users/${a.id}/deactivate`,
        {},
        { cookie: b.cookie }
      ),
    ])
    // One wins. The other is refused (signed out by the winner's change, or
    // stopped by the guard): never two successes, never zero admins left.
    const statuses = [first.status, second.status].sort()
    expect(statuses[0]).toBe(200)
    expect([401, 403, 409]).toContain(statuses[1])
    const left = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND disabled_at IS NULL AND must_change_password = 0"
    ).first<{ n: number }>()
    expect(left?.n).toBe(1)
  })
})

describe("the guard itself, run without any race", () => {
  const changes = async (statement: D1PreparedStatement) =>
    (await env.DB.batch([statement]))[0].meta.changes

  it("does nothing for someone whose access has just ended", async () => {
    // A request that passed the role check a moment before the person was
    // demoted reaches the database as this: a customer id as the actor.
    const stale = await signUp("stale.actor@example.com")
    const victim = await makeAdmin("stale.victim@example.com")
    await makeAdmin("stale.bystander@example.com")

    expect(
      await changes(deactivateStatement(env.DB, stale.id, victim.id))
    ).toBe(0)
    expect(
      await changes(
        roleChangeStatement(env.DB, stale.id, victim.id, "customer")
      )
    ).toBe(0)
    const row = await env.DB.prepare(
      "SELECT role, disabled_at FROM users WHERE id = ?"
    )
      .bind(victim.id)
      .first<{ role: string; disabled_at: string | null }>()
    expect(row).toEqual({ role: "admin", disabled_at: null })
  })

  it("does nothing for an admin who is off or hasn't chosen a password yet", async () => {
    const owner = await makeAdmin("pending.owner@example.com")
    const victim = await makeAdmin("pending.victim@example.com")
    const invited = await invite(owner.cookie, "pending.actor@example.com")
    // The invited admin still has the temporary password.
    expect(
      await changes(
        deactivateStatement(env.DB, invited.body.admin.id, victim.id)
      )
    ).toBe(0)
  })

  it("doesn't count an invite nobody has used, or one that ran out", async () => {
    // Start from a clean slate: the only admins are the ones made here.
    await env.DB.prepare(
      "UPDATE users SET role = 'customer' WHERE role = 'admin'"
    ).run()
    const subject = await signUp("count.subject@example.com")
    await setRole("count.subject@example.com", "admin")
    const owner = await signUp("count.owner@example.com")
    await setRole("count.owner@example.com", "admin")
    const asker = (id: string) =>
      env.DB.prepare(`SELECT ${anotherAdminCanAct("?1")} AS ok`)
        .bind(id)
        .first<{ ok: number }>()

    // The owner can act, so someone other than the subject remains.
    expect((await asker(subject.id))?.ok).toBe(1)

    // An invite nobody has used, and one that ran out, are not counted:
    // with the owner gone, nobody else could sign in and act.
    const pending = await invite(
      await logIn("count.owner@example.com", PASSWORD).then(cookieFrom),
      "count.pending@example.com"
    )
    expect(pending.status).toBe(201)
    await env.DB.prepare(
      "UPDATE users SET disabled_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?"
    )
      .bind(owner.id)
      .run()
    expect((await asker(subject.id))?.ok).toBe(0)
    await env.DB.prepare(
      "UPDATE users SET temp_password_expires_at = '2000-01-01T00:00:00.000Z' WHERE id = ?"
    )
      .bind(pending.body.admin.id)
      .run()
    expect((await asker(subject.id))?.ok).toBe(0)

    // And the actor check says the same about the owner now.
    const check = await env.DB.prepare(`SELECT ${actorCanAct("?1")} AS ok`)
      .bind(owner.id)
      .first<{ ok: number }>()
    expect(check?.ok).toBe(0)
  })
})

describe("what an admin can't do to a turned-off admin, and old sessions", () => {
  it("won't lower a turned-off admin to a customer, so they stay reachable", async () => {
    const owner = await makeAdmin("off.owner@example.com")
    const other = await makeAdmin("off.target@example.com")
    await send(
      env,
      "POST",
      `/admin/users/${other.id}/deactivate`,
      {},
      { cookie: owner.cookie }
    )

    const refused = await send<Failure>(
      env,
      "PATCH",
      `/admin/users/${other.id}/role`,
      { role: "customer" },
      { cookie: owner.cookie }
    )
    expect(refused.status).toBe(409)
    expect(refused.body.error).toMatch(/turn this admin back on/i)

    // Turned back on, the change works.
    await send(
      env,
      "POST",
      `/admin/users/${other.id}/reactivate`,
      {},
      { cookie: owner.cookie }
    )
    const ok = await send(
      env,
      "PATCH",
      `/admin/users/${other.id}/role`,
      { role: "customer" },
      { cookie: owner.cookie }
    )
    expect(ok.status).toBe(200)
  })

  it("treats a session opened with a temporary password as signed out once it runs out", async () => {
    const owner = await makeAdmin("expiry.owner@example.com")
    const made = await invite(owner.cookie, "expiry.invited@example.com")
    const cookie = cookieFrom(
      await logIn("expiry.invited@example.com", made.body.temporaryPassword)
    )
    expect(
      (await api<MeResponse>(env, "/auth/me", { cookie })).body.user
    ).not.toBeNull()

    await env.DB.prepare(
      "UPDATE users SET temp_password_expires_at = ? WHERE id = ?"
    )
      .bind(new Date(Date.now() - 1000).toISOString(), made.body.admin.id)
      .run()
    expect(
      (await api<MeResponse>(env, "/auth/me", { cookie })).body.user
    ).toBeNull()
    const change = await send<Failure>(
      env,
      "POST",
      "/auth/password",
      {
        currentPassword: made.body.temporaryPassword,
        newPassword: "a password chosen too late",
      },
      { cookie }
    )
    expect(change.status).toBe(401)
  })
})
