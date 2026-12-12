import { applyD1Migrations, env as bindings } from "cloudflare:test"
import type { D1Migration } from "cloudflare:test"

import app from "../index"

// A fresh in-memory database with every migration applied. Call it in
// beforeAll of each test file; storage is reset between files.
export async function startTestEnv() {
  const { TEST_MIGRATIONS, ...rest } = bindings as Env & {
    TEST_MIGRATIONS: D1Migration[]
  }
  const env: Env = { ...rest, ENVIRONMENT: "test" }
  await applyD1Migrations(env.DB, TEST_MIGRATIONS)
  return { env }
}

export type Res<T> = { status: number; body: T; headers: Headers }

async function toRes<T>(res: Response): Promise<Res<T>> {
  const body = res.headers.get("Content-Type")?.startsWith("application/json")
    ? await res.json()
    : null
  return { status: res.status, body: body as T, headers: res.headers }
}

// One helper every test uses: calls the API like a browser would.
export async function api<T>(
  env: Env,
  path: string,
  { cookie }: { cookie?: string } = {}
): Promise<Res<T>> {
  const headers: Record<string, string> = {}
  if (cookie) headers.Cookie = cookie
  return toRes<T>(
    await app.fetch(
      new Request(`https://app.test/api${path}`, { headers }),
      env
    )
  )
}

// A change (POST...) the way the app's own pages send it: same origin, JSON.
export async function send<T>(
  env: Env,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
  {
    cookie,
    headers: extra = {},
  }: { cookie?: string; headers?: Record<string, string> } = {}
): Promise<Res<T>> {
  const headers: Record<string, string> = {
    Origin: "https://app.test",
    "Content-Type": "application/json",
    ...extra,
  }
  if (cookie) headers.Cookie = cookie
  return toRes<T>(
    await app.fetch(
      new Request(`https://app.test/api${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env
    )
  )
}

/** The `name=value` part of a Set-Cookie header, to send back as `Cookie`. */
export function cookieFrom(res: { headers: Headers }) {
  return res.headers.get("Set-Cookie")?.split(";")[0] ?? ""
}
