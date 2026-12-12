// Optional secrets that `wrangler types` can't see (set with
// `npx wrangler secret put NAME`, locally in .dev.vars). Add yours here.
interface Env {
  EXAMPLE_SECRET?: string
}
declare namespace Cloudflare {
  interface Env {
    EXAMPLE_SECRET?: string
  }
}
