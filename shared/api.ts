// The contract between the React app (src/) and the Worker API (worker/).
// Both sides import these types; change them deliberately and on both sides.

// Every error response: { error: "What happened and what to do" }.
export type ApiError = { error: string }

// GET /api/health
export type HealthResponse = {
  ok: true
  // "production", "development" or "test" (wrangler.jsonc / .dev.vars).
  environment: string
  // ISO time on the server, so the app can show the API answered just now.
  time: string
}
