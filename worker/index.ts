import { Hono } from "hono"
import type { HealthResponse } from "../shared/api"
import { HttpError, type AppEnv } from "./http"
import { sameOrigin } from "./csrf"
import { account } from "./routes/account"
import { admin } from "./routes/admin"
import { auth } from "./routes/auth"
import { demo } from "./routes/demo"
import { google } from "./routes/google"
import { catalogue } from "./routes/catalogue"
import { productImages } from "./routes/product-images"
import { media } from "./routes/media"

// The Worker. Requests to /api/* and /media/* land here (wrangler.jsonc
// "run_worker_first"); everything else is the React app from dist/.
const app = new Hono<AppEnv>().basePath("/api")

app.get("/health", (c) =>
  c.json<HealthResponse>({
    ok: true,
    environment: c.env.ENVIRONMENT,
    time: new Date().toISOString(),
  })
)

// Public catalogue reads (categories, products): no sign-in needed.
app.route("/", catalogue)
app.route("/", productImages)

// Customer accounts: sign up, sign in, sign out, who am I.
app.route("/", auth)

// The signed-in person's own account page: profile.
app.route("/", account)
// Demo sign-ins: answer 404 unless DEMO_MODE is on.
app.route("/", demo)

// Sign in with Google: start, callback and which providers are switched on.
app.route("/", google)

// The admin dashboard: every /api/admin/* route needs the admin role.
app.route("/", admin)

// Add routes here, e.g. app.route("/", items) from worker/routes/items.ts.
// Validate every request body with zod; never trust who the client says it is.

// /api/* is the API; /media/* serves videos with byte-range support.
const root = new Hono<AppEnv>()
// User data must never be cached by the browser or anything in between.
// The public catalogue routes opt in to a short cache by setting their own
// Cache-Control (worker/routes/catalogue.ts); everything else stays no-store.
root.use("/api/*", async (c, next) => {
  await next()
  if (!c.res.headers.has("Cache-Control")) {
    c.res.headers.set("Cache-Control", "private, no-store")
  }
})
// Anything that changes something must come from the app's own pages.
root.use("/api/*", sameOrigin)

root.route("/", app)
root.route("/", media)

root.notFound((c) => c.json({ error: "There's no API endpoint here." }, 404))

root.onError((error, c) => {
  if (error instanceof HttpError) {
    if (error.retryAfter) c.header("Retry-After", String(error.retryAfter))
    return c.json(
      { error: error.message, ...(error.code ? { code: error.code } : {}) },
      error.status
    )
  }
  // Log for the owner; never send internals (stack traces, SQL) to the client.
  console.error(
    "Unhandled API error:",
    error instanceof Error ? error.message : "unknown"
  )
  return c.json(
    { error: "Something went wrong on our side. Try again in a moment." },
    500
  )
})

export default root
