import { Hono } from "hono"

import type { AdminMeResponse } from "../../shared/api"
import { requireRole, type UserEnv } from "../auth"

// The admin dashboard's API. Everything under /api/admin/* needs an admin:
// the guard below runs first for the whole prefix, so a route added here
// can't forget it. Later admin routers (products, orders, ...) mount in
// worker/index.ts and use the same guard. Rules: docs/SECURITY.md §4 and §10.

export const admin = new Hono<UserEnv>()

admin.use("/admin/*", requireRole("admin"))

// Who is signed in to the admin area. The dashboard's shell calls this to
// decide between showing itself and "no access".
admin.get("/admin/me", (c) => c.json<AdminMeResponse>({ user: c.get("user") }))
