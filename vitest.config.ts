import { cloudflareTest } from "@cloudflare/vitest-plugin"
import { defineConfig } from "vitest/config"

// Worker tests run inside the Workers runtime (workerd via Miniflare) with the
// bindings from wrangler.jsonc. With D1 enabled, read the migrations here with
// readD1Migrations("./migrations") and apply them in the test (see docs/GUIDE.md).
export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        // Everything the API reads is set here, so tests never depend on a
        // local .dev.vars (it's gitignored; these values override it).
        bindings: { ENVIRONMENT: "test" },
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
