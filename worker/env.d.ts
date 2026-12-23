// Optional secrets that `wrangler types` can't see (set with
// `npx wrangler secret put NAME`, locally in .dev.vars). Add yours here.
// Google sign-in (docs/ENV_AND_SECRETS.md): both are missing until the owner
// creates the Google client, and the button is then switched off.
interface Env {
  EXAMPLE_SECRET?: string
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  // "true" only locally and on a separate demo Worker (never production).
  DEMO_MODE?: string
}
declare namespace Cloudflare {
  interface Env {
    EXAMPLE_SECRET?: string
    GOOGLE_CLIENT_ID?: string
    GOOGLE_CLIENT_SECRET?: string
    DEMO_MODE?: string
  }
}
