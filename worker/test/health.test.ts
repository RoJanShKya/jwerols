import { env } from "cloudflare:test"
import { describe, expect, it } from "vitest"
import type { HealthResponse } from "../../shared/api"
import app from "../index"

describe("GET /api/health", () => {
  it("answers ok, uncached", async () => {
    const response = await app.fetch(
      new Request("https://app.test/api/health"),
      env
    )
    expect(response.status).toBe(200)
    expect(response.headers.get("Cache-Control")).toBe("private, no-store")
    const body = (await response.json()) as HealthResponse
    expect(body.ok).toBe(true)
    expect(body.environment).toBe("test")
  })

  it("answers unknown paths with a JSON 404", async () => {
    const response = await app.fetch(
      new Request("https://app.test/api/nope"),
      env
    )
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({
      error: "There's no API endpoint here.",
    })
  })
})
