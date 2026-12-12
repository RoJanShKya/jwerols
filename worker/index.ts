import { Hono } from "hono"
import type { HealthResponse } from "../shared/api"
import { HttpError, type AppEnv } from "./http"
import { catalogue } from "./routes/catalogue"

// The API Worker. Requests to /api/* land here (wrangler.jsonc
// "run_worker_first"); everything else is the React app from dist/.
const app = new Hono<AppEnv>().basePath("/api")

// User data must never be cached by the browser or anything in between.
// The public catalogue routes opt in to a short cache by setting their own
// Cache-Control (worker/routes/catalogue.ts); everything else stays no-store.
app.use("*", async (c, next) => {
  await next()
  if (!c.res.headers.has("Cache-Control")) {
    c.res.headers.set("Cache-Control", "private, no-store")
  }
})

app.get("/health", (c) =>
  c.json<HealthResponse>({
    ok: true,
    environment: c.env.ENVIRONMENT,
    time: new Date().toISOString(),
  })
)

// Public catalogue reads (categories, products): no sign-in needed.
app.route("/", catalogue)

// Add routes here, e.g. app.route("/", items) from worker/routes/items.ts.
// Validate every request body with zod; never trust who the client says it is.

app.notFound((c) => c.json({ error: "There's no API endpoint here." }, 404))

app.onError((error, c) => {
  if (error instanceof HttpError) {
    return c.json({ error: error.message }, error.status)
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

export default app
