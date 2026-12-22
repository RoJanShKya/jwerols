import { beforeAll, describe, expect, it } from "vitest"

import type {
  AdminImagesResponse,
  AuthResponse,
  BulkStatusResponse,
  ProductDetail,
} from "../../shared/api"
import app from "../index"
import { api, cookieFrom, send, startTestEnv } from "./harness"

// Product photos (AD2-3): upload, safety checks, order, alt text, removal,
// serving, and the publish check.

let env: Env
let admin: string
let shopper: string
beforeAll(async () => {
  ;({ env } = await startTestEnv())
  const make = async (email: string) => {
    const res = await send<AuthResponse>(
      env,
      "POST",
      "/auth/signup",
      { name: "Test Person", email, password: "correct horse battery" },
      { headers: { "CF-Connecting-IP": `198.51.100.${email.length}` } }
    )
    return { cookie: cookieFrom(res), id: res.body.user.id }
  }
  const a = await make("img-admin@example.com")
  admin = a.cookie
  await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?")
    .bind(a.id)
    .run()
  shopper = (await make("img-shopper@x.com")).cookie
  await env.DB.prepare(
    `INSERT INTO products (id, slug, sku, name, category_id, price, status, description)
     VALUES ('im1','im-1','IM-1','Photo ring','rings',5000,'draft','A ring.'),
            ('im2','im-2','IM-2','Other ring','rings',4000,'draft','A ring.')`
  ).run()
})

type Failure = { error: string }
type Images = AdminImagesResponse & Failure

// Just enough of each format for the check on the first bytes.
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]
const JPG = [0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]
const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]
const bytes = (head: number[], extra = 0) =>
  new Uint8Array([...head, ...new Uint8Array(extra)])

async function upload(
  productId: string,
  file: Uint8Array | null,
  { name = "photo.png", alt = "A ring on a hand", cookie = admin } = {}
) {
  const form = new FormData()
  if (file) form.append("file", new File([file], name))
  if (alt !== null) form.append("alt", alt)
  const body = new Response(form)
  const res = await app.fetch(
    new Request(`https://app.test/api/admin/products/${productId}/images`, {
      method: "POST",
      headers: {
        Origin: "https://app.test",
        Cookie: cookie,
        "Content-Type": body.headers.get("Content-Type") ?? "",
        "Content-Length": String((await body.clone().arrayBuffer()).byteLength),
      },
      body: body.body,
      // @ts-expect-error workerd needs this for a streamed request body
      duplex: "half",
    }),
    env
  )
  return {
    status: res.status,
    body: (await res.json()) as Images,
  }
}
const list = (id: string, cookie = admin) =>
  api<Images>(env, `/admin/products/${id}/images`, { cookie })
const patch = (id: string, imageId: string, body: unknown) =>
  send<Images>(env, "PATCH", `/admin/products/${id}/images/${imageId}`, body, {
    cookie: admin,
  })
const order = (id: string, ids: string[]) =>
  send<Images>(
    env,
    "PUT",
    `/admin/products/${id}/images/order`,
    { ids },
    { cookie: admin }
  )
const remove = (id: string, imageId: string) =>
  send<Images>(
    env,
    "DELETE",
    `/admin/products/${id}/images/${imageId}`,
    undefined,
    { cookie: admin }
  )
const publish = (ids: string[]) =>
  send<BulkStatusResponse>(
    env,
    "POST",
    "/admin/products/status",
    { ids, status: "active" },
    { cookie: admin }
  )
const objects = async () =>
  (await env.FILES.list({ prefix: "products/" })).objects.length

describe("access", () => {
  it("is for admins only", async () => {
    expect((await upload("im1", bytes(PNG), { cookie: shopper })).status).toBe(
      403
    )
    expect((await list("im1", shopper)).status).toBe(403)
    expect((await api(env, "/admin/products/im1/images")).status).toBe(401)
    expect(
      (await api(env, "/admin/product-images/x", { cookie: shopper })).status
    ).toBe(403)
  })
})

describe("upload", () => {
  it("stores the photo in R2, lists it, audits it, and serves it only to admins while a draft", async () => {
    const before = await objects()
    const res = await upload("im1", bytes(PNG, 100))
    expect(res.status).toBe(201)
    expect(res.body.images).toHaveLength(1)
    const image = res.body.images[0]!
    expect(image).toMatchObject({ alt: "A ring on a hand" })
    expect(image.url).toBe(`/api/admin/product-images/${image.id}`)
    expect((await objects()) - before).toBe(1)
    const audit = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM audit_log WHERE action = 'product.image_add' AND entity_id = 'im1'"
    ).first<{ n: number }>()
    expect(audit?.n).toBe(1)

    // A draft's photo is for admins only.
    const asAdmin = await app.fetch(
      new Request(`https://app.test${image.url}`, {
        headers: { Cookie: admin },
      }),
      env
    )
    expect(asAdmin.status).toBe(200)
    expect(asAdmin.headers.get("content-type")).toBe("image/png")
    expect(asAdmin.headers.get("x-content-type-options")).toBe("nosniff")
    expect((await api(env, `/product-images/${image.id}`)).status).toBe(404)
    expect((await api(env, image.url.replace("/api", ""))).status).toBe(401)
  })

  it("accepts JPEG and WebP, and puts new photos last", async () => {
    const jpg = await upload("im1", bytes(JPG, 50), {
      name: "a.jpg",
      alt: "Second",
    })
    const webp = await upload("im1", bytes(WEBP, 50), {
      name: "b.webp",
      alt: "Third",
    })
    expect(webp.status).toBe(201)
    expect(jpg.status).toBe(201)
    expect(webp.body.images.map((i) => i.alt)).toEqual([
      "A ring on a hand",
      "Second",
      "Third",
    ])
  })

  it("refuses what isn't a photo, and leaves nothing behind", async () => {
    const before = await objects()
    const rows = (await list("im1")).body.images.length
    const refuse = async (
      file: Uint8Array | null,
      opts: object,
      status: number,
      text: RegExp
    ) => {
      const r = await upload("im1", file, opts)
      expect(r.status, JSON.stringify(opts)).toBe(status)
      expect((r.body as unknown as Failure).error).toMatch(text)
    }
    // Named .png but really a script or text.
    await refuse(
      new TextEncoder().encode("<script>alert(1)</script>"),
      { name: "x.png" },
      400,
      /doesn't look like/
    )
    // A real PNG under a name that isn't allowed.
    await refuse(bytes(PNG), { name: "x.svg" }, 400, /JPG, PNG or WebP/)
    await refuse(bytes(PNG), { name: "x.html" }, 400, /JPG, PNG or WebP/)
    await refuse(bytes(PNG), { name: "noextension" }, 400, /JPG, PNG or WebP/)
    await refuse(new Uint8Array(0), {}, 400, /empty/)
    await refuse(null, {}, 400, /field called "file"/)
    await refuse(bytes(PNG), { alt: "  " }, 400, /Describe/)
    await refuse(bytes(PNG), { alt: "x".repeat(141) }, 400, /up to 140/)
    expect(await objects()).toBe(before)
    expect((await list("im1")).body.images).toHaveLength(rows)
  })

  it("refuses a photo over 5 MB", async () => {
    const r = await upload("im2", bytes(PNG, 5 * 1024 * 1024 + 10))
    expect(r.status).toBe(413)
    expect((await list("im2")).body.images).toHaveLength(0)
  })

  it("404s for a product that doesn't exist, and stops at ten photos", async () => {
    expect((await upload("nope", bytes(PNG))).status).toBe(404)
    for (let i = 0; i < 10; i++)
      await upload("im2", bytes(PNG), { alt: `n${i}` })
    const before = await objects()
    const eleventh = await upload("im2", bytes(PNG), { alt: "eleventh" })
    expect(eleventh.status).toBe(409)
    expect(await objects()).toBe(before)
    expect((await list("im2")).body.images).toHaveLength(10)
  })
})

describe("alt text, order and removal", () => {
  it("changes alt text, and the cover with the order", async () => {
    const [a, b, c] = (await list("im1")).body.images
    const changed = await patch("im1", b!.id, { alt: "Side view" })
    expect(changed.body.images.map((i) => i.alt)).toEqual([
      "A ring on a hand",
      "Side view",
      "Third",
    ])
    expect((await patch("im1", b!.id, { alt: " " })).status).toBe(400)
    expect((await patch("im1", "missing", { alt: "x" })).status).toBe(404)

    const moved = await order("im1", [c!.id, a!.id, b!.id])
    expect(moved.body.images.map((i) => i.id)).toEqual([c!.id, a!.id, b!.id])
    // A list that isn't exactly the photos is refused.
    expect((await order("im1", [c!.id, a!.id])).status).toBe(409)
    expect((await order("im1", [c!.id, c!.id, a!.id])).status).toBe(409)
    expect((await order("im1", [...[c!.id, a!.id, b!.id], "x"])).status).toBe(
      409
    )
  })

  it("the public card and page show the cover once the product is live", async () => {
    const images = (await list("im1")).body.images
    expect((await publish(["im1"])).body.changed).toHaveLength(1)
    const detail = await api<ProductDetail>(env, "/products/im-1")
    expect(detail.body.images.map((i) => i.id)).toEqual(images.map((i) => i.id))
    const first = detail.body.images[0]!
    const res = await app.fetch(
      new Request(`https://app.test${first.url}`),
      env
    )
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toContain("public")
    expect(res.headers.get("content-security-policy")).toContain("sandbox")
  })

  it("keeps a published product's last photo, but frees one that isn't live", async () => {
    let images = (await list("im1")).body.images
    while (images.length > 1)
      images = (await remove("im1", images[0]!.id)).body.images
    const last = await remove("im1", images[0]!.id)
    expect(last.status).toBe(409)
    expect((await list("im1")).body.images).toHaveLength(1)
    // Unpublished, it can go; the object goes with the row.
    await send(
      env,
      "POST",
      "/admin/products/status",
      { ids: ["im1"], status: "draft" },
      { cookie: admin }
    )
    const before = await objects()
    expect((await remove("im1", images[0]!.id)).body.images).toEqual([])
    expect(await objects()).toBe(before - 1)
    expect((await remove("im1", images[0]!.id)).status).toBe(404)
  })
})

describe("publishing needs a photo", () => {
  it("skips a product with a description but no photo, and says what's missing", async () => {
    const r = await publish(["im1"])
    expect(r.body.changed).toEqual([])
    expect(r.body.blocked).toEqual([
      { id: "im1", name: "Photo ring", reason: "Add a photo first." },
    ])
  })
})
