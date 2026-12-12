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

// One helper every test uses: calls the API like a browser would.
export async function api<T>(env: Env, path: string): Promise<Res<T>> {
  const res = await app.fetch(new Request(`https://app.test/api${path}`), env)
  const body = res.headers.get("Content-Type")?.startsWith("application/json")
    ? await res.json()
    : null
  return { status: res.status, body: body as T, headers: res.headers }
}
