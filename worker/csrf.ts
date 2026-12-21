import { createMiddleware } from "hono/factory"

import { HttpError, type AppEnv } from "./http"

// Cookies are sent automatically, so any request that changes something must
// prove it came from the app's own pages (docs/SECURITY.md §2). Browsers send
// Sec-Fetch-Site and Origin, which a web page can't forge. GET requests never
// change anything, so they pass.

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"])

export const sameOrigin = createMiddleware<AppEnv>(async (c, next) => {
  if (!SAFE_METHODS.has(c.req.method)) {
    const site = c.req.header("Sec-Fetch-Site")
    const origin = c.req.header("Origin")
    let ok = site === "same-origin"
    if (!ok && origin) {
      try {
        ok = new URL(origin).host === new URL(c.req.url).host
      } catch {
        ok = false
      }
    }
    if (!ok) {
      throw new HttpError(
        403,
        "The app refused a request that didn't come from its own pages. Reload the page and try again."
      )
    }
  }
  await next()
})
