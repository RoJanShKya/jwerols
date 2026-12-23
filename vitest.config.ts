import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin"
import { defineConfig } from "vitest/config"

// Worker tests run inside the Workers runtime (workerd via Miniflare) with the
// bindings from wrangler.jsonc: D1 is a local in-memory database. The
// migrations are read here (in Node) and applied by startTestEnv() in each
// test file (worker/test/harness.ts).
export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        // Everything the API reads is set here, so tests never depend on a
        // local .dev.vars (it's gitignored; these values override it).
        bindings: {
          ENVIRONMENT: "test",
          DEMO_MODE: "false",
          GOOGLE_CLIENT_ID: "test-client-id.apps.googleusercontent.com",
          GOOGLE_CLIENT_SECRET: "test-client-secret",
          TEST_MIGRATIONS: await readD1Migrations("./migrations"),
        },
      },
    })),
  ],
  test: {
    include: ["worker/**/*.test.ts"],
    // workerd can't read vitest's on-disk module cache.
    fsModuleCache: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
})
