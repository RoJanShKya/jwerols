import { beforeAll, describe, expect, it } from "vitest"

import {
  WISHLIST_LIMIT,
  type AccountProfile,
  type AuthResponse,
  type WishlistResponse,
} from "../../shared/api"
import { api, cookieFrom, send, startTestEnv } from "./harness"

let env: Env
// Made up here, in the test only; they never reach the real database.
const addProduct = (
  slug: string,
  status = "active",
  created = "2026-01-01T00:00:00Z"
) =>
  env.DB.prepare(
    `INSERT INTO products (id, slug, sku, name, category_id, price, stock, status, created_at, updated_at)
     VALUES (?1, ?1, ?2, ?3, 'earrings', 900, 3, ?4, ?5, ?5)`
  )
    .bind(slug, `SKU-${slug}`, `Name ${slug}`, status, created)
    .run()

beforeAll(async () => {
  ;({ env } = await startTestEnv())
  for (const slug of ["ring-a", "ring-b", "ring-c"]) await addProduct(slug)
  await addProduct("ring-draft", "draft")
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

const PASSWORD = "correct horse battery"
const NEW_PASSWORD = "a brand new passphrase"

async function signIn(email: string, address: string, password = PASSWORD) {
  return send<AuthResponse & Failure>(
    env,
    "POST",
    "/auth/login",
    { email, password },
    { headers: { "CF-Connecting-IP": address } }
  )
}

const changePassword = (
  cookie: string | undefined,
  currentPassword: string,
  newPassword: string
) =>
  send<Failure>(
    env,
    "POST",
    "/account/password",
    { currentPassword, newPassword },
    { cookie }
  )

describe("POST /account/password", () => {
  it("needs a signed-in person", async () => {
    const res = await changePassword(undefined, "x", NEW_PASSWORD)
    expect(res.status).toBe(401)
  })

  it("changes the password, keeps this session and ends the others", async () => {
    const first = await signUp("pw@example.com")
    const other = cookieFrom(await signIn("pw@example.com", "198.51.100.200"))
    const res = await changePassword(first.cookie, PASSWORD, NEW_PASSWORD)
    expect(res.status).toBe(200)
    // This browser is still signed in; the other one is not.
    const mine = await api<AccountProfile>(env, "/account/profile", {
      cookie: first.cookie,
    })
    expect(mine.status).toBe(200)
    const theirs = await api<Failure>(env, "/account/profile", {
      cookie: other,
    })
    expect(theirs.status).toBe(401)
    // The old password no longer works, the new one does.
    expect((await signIn("pw@example.com", "198.51.100.201")).status).toBe(401)
    expect(
      (await signIn("pw@example.com", "198.51.100.202", NEW_PASSWORD)).status
    ).toBe(200)
  })

  it("refuses a wrong current password and a too short new one", async () => {
    const { cookie } = await signUp("pwbad@example.com")
    expect(
      (await changePassword(cookie, "not it at all", NEW_PASSWORD)).status
    ).toBe(400)
    expect((await changePassword(cookie, PASSWORD, "short")).status).toBe(400)
  })

  it("slows down repeated wrong guesses", async () => {
    const { cookie } = await signUp("pwrate@example.com")
    let last = 0
    for (let i = 0; i < 7; i++) {
      last = (await changePassword(cookie, `wrong guess ${i}`, NEW_PASSWORD))
        .status
    }
    expect(last).toBe(429)
  })

  it("is not available for an account connected to Google", async () => {
    const { id, cookie } = await signUp("pwgoogle@example.com")
    await env.DB.prepare(
      "INSERT INTO oauth_identities (provider, subject, user_id) VALUES ('google', 'sub-account-pw', ?)"
    )
      .bind(id)
      .run()
    expect((await changePassword(cookie, PASSWORD, NEW_PASSWORD)).status).toBe(
      409
    )
  })
})

describe("POST /account/sessions/end-others", () => {
  const endOthers = (cookie?: string) =>
    send<{ ended: number } & Failure>(
      env,
      "POST",
      "/account/sessions/end-others",
      {},
      { cookie }
    )

  it("needs a signed-in person", async () => {
    expect((await endOthers()).status).toBe(401)
  })

  it("ends the other sessions only, and says how many", async () => {
    const first = await signUp("others@example.com")
    await signIn("others@example.com", "198.51.100.210")
    await signIn("others@example.com", "198.51.100.211")
    const res = await endOthers(first.cookie)
    expect(res.body.ended).toBe(2)
    const mine = await api<AccountProfile>(env, "/account/profile", {
      cookie: first.cookie,
    })
    expect(mine.status).toBe(200)
    expect((await endOthers(first.cookie)).body.ended).toBe(0)
  })
})

describe("wishlist", () => {
  const list = (cookie?: string) =>
    api<WishlistResponse & Failure>(env, "/account/wishlist", { cookie })
  const save = (cookie: string | undefined, productId: string) =>
    send<Failure>(env, "POST", "/account/wishlist", { productId }, { cookie })
  const remove = (cookie: string | undefined, productId: string) =>
    send<Failure>(env, "DELETE", `/account/wishlist/${productId}`, undefined, {
      cookie,
    })

  it("needs a signed-in person", async () => {
    expect((await list()).status).toBe(401)
    expect((await save(undefined, "ring-a")).status).toBe(401)
    expect((await remove(undefined, "ring-a")).status).toBe(401)
  })

  it("starts empty, saves products and lists them newest first", async () => {
    const { cookie } = await signUp("wish1@example.com")
    expect((await list(cookie)).body.products).toEqual([])
    expect((await save(cookie, "ring-a")).status).toBe(201)
    await env.DB.prepare(
      "UPDATE wishlist_items SET created_at = '2026-01-01T00:00:00Z'"
    ).run()
    expect((await save(cookie, "ring-b")).status).toBe(201)
    const res = await list(cookie)
    expect(res.status).toBe(200)
    expect(res.body.products.map((p) => p.slug)).toEqual(["ring-b", "ring-a"])
    expect(res.body.products[0]).toMatchObject({
      name: "Name ring-b",
      price: 900,
      inStock: true,
    })
    expect(res.headers.get("Cache-Control")).toBe("private, no-store")
  })

  it("keeps a product once however often it is saved", async () => {
    const { cookie } = await signUp("wish2@example.com")
    await save(cookie, "ring-a")
    expect((await save(cookie, "ring-a")).status).toBe(201)
    expect((await list(cookie)).body.products).toHaveLength(1)
  })

  it("removes a product, and removing it again is fine", async () => {
    const { cookie } = await signUp("wish3@example.com")
    await save(cookie, "ring-a")
    expect((await remove(cookie, "ring-a")).status).toBe(200)
    expect((await remove(cookie, "ring-a")).status).toBe(200)
    expect((await list(cookie)).body.products).toEqual([])
  })

  it("keeps each person's list to themselves", async () => {
    const mine = await signUp("wish4@example.com")
    const other = await signUp("wish5@example.com")
    await save(mine.cookie, "ring-a")
    expect((await list(other.cookie)).body.products).toEqual([])
    await remove(other.cookie, "ring-a")
    expect((await list(mine.cookie)).body.products).toHaveLength(1)
  })

  it("refuses a product that doesn't exist or isn't on sale", async () => {
    const { cookie } = await signUp("wish6@example.com")
    expect((await save(cookie, "no-such-product")).status).toBe(404)
    expect((await save(cookie, "ring-draft")).status).toBe(404)
    const bad = await send<Failure>(
      env,
      "POST",
      "/account/wishlist",
      {},
      { cookie }
    )
    expect(bad.status).toBe(400)
  })

  it("hides a product that stops being on sale and shows it again later", async () => {
    const { cookie } = await signUp("wish7@example.com")
    await save(cookie, "ring-c")
    await env.DB.prepare(
      "UPDATE products SET status = 'archived' WHERE id = 'ring-c'"
    ).run()
    expect((await list(cookie)).body.products).toEqual([])
    await env.DB.prepare(
      "UPDATE products SET status = 'active' WHERE id = 'ring-c'"
    ).run()
    expect((await list(cookie)).body.products).toHaveLength(1)
  })

  it("stops at the limit but still allows saving what is already saved", async () => {
    const { id, cookie } = await signUp("wish8@example.com")
    const statements = []
    for (let i = 0; i < WISHLIST_LIMIT; i++) {
      await addProduct(`bulk-${i}`)
      statements.push(
        env.DB.prepare(
          "INSERT INTO wishlist_items (user_id, product_id) VALUES (?, ?)"
        ).bind(id, `bulk-${i}`)
      )
    }
    await env.DB.batch(statements)
    const over = await save(cookie, "ring-a")
    expect(over.status).toBe(409)
    expect(over.body.error).toMatch(/full/i)
    expect((await save(cookie, "bulk-3")).status).toBe(201)
  })

  it("is removed with the person", async () => {
    const { id, cookie } = await signUp("wish9@example.com")
    await save(cookie, "ring-a")
    await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(id).run()
    const left = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM wishlist_items WHERE user_id = ?"
    )
      .bind(id)
      .first<{ n: number }>()
    expect(left?.n).toBe(0)
  })
})
