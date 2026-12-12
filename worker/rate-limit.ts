import type { Context } from "hono"

import { HttpError, type AppEnv } from "./http"
import { hashToken } from "./password"

// Fixed 15-minute windows kept in D1 (docs/SECURITY.md §3). Each attempt is
// counted atomically *before* it is checked, so many guesses sent at once
// can't slip past the limit.

export const WINDOW_MS = 15 * 60 * 1000

/** Counts one attempt per key. Returns null when every key is within its
 *  limit, otherwise the start of the window that frees up last. */
export async function claimAttempts(
  db: D1Database,
  keys: [key: string, limit: number][]
) {
  const at = Date.now()
  const start = new Date(at).toISOString()
  const cutoff = new Date(at - WINDOW_MS).toISOString()
  const [, ...results] = await db.batch<{
    count: number
    window_start: string
  }>([
    // Housekeeping: windows that have ended.
    db
      .prepare("DELETE FROM login_attempts WHERE window_start <= ?")
      .bind(cutoff),
    ...keys.map(([key]) =>
      db
        .prepare(
          `INSERT INTO login_attempts (key, window_start, count) VALUES (?1, ?2, 1)
           ON CONFLICT (key) DO UPDATE SET
             count = CASE WHEN window_start <= ?3 THEN 1 ELSE count + 1 END,
             window_start = CASE WHEN window_start <= ?3 THEN ?2 ELSE window_start END
           RETURNING count, window_start`
        )
        .bind(key, start, cutoff)
    ),
  ])
  let blockedUntil: string | null = null
  results.forEach((result, index) => {
    const row = result.results[0]
    const limit = keys[index]?.[1] ?? 0
    if (
      row &&
      row.count > limit &&
      (!blockedUntil || row.window_start > blockedUntil)
    ) {
      blockedUntil = row.window_start
    }
  })
  return blockedUntil as string | null
}

/** Throws a 429 that tells the person (and the browser) how long to wait. */
export function tooMany(message: string, windowStart: string): never {
  const freesAt = new Date(windowStart).getTime() + WINDOW_MS
  const seconds = Math.max(1, Math.ceil((freesAt - Date.now()) / 1000))
  throw new HttpError(429, message, seconds)
}

export function forgetAttempts(db: D1Database, key: string) {
  return db.prepare("DELETE FROM login_attempts WHERE key = ?").bind(key).run()
}

/** Gives back one attempt (a successful sign-in shouldn't eat into the
 *  limit that offices sharing one address have to share). */
export function refundAttempt(db: D1Database, key: string) {
  return db
    .prepare(
      "UPDATE login_attempts SET count = MAX(count - 1, 0) WHERE key = ?"
    )
    .bind(key)
    .run()
}

/** A hash of the caller's address (CF-Connecting-IP is set by Cloudflare and
 *  can't be spoofed through the edge); the address itself isn't stored. */
export async function ipKey(c: Context<AppEnv>) {
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown"
  return (await hashToken(ip)).slice(0, 32)
}
