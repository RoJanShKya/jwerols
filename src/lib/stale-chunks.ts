import { STORAGE_PREFIX } from "@/lib/app"

const RELOADED_AT = `${STORAGE_PREFIX}:chunk-reload`

// Vite reports a failed dynamic import here. Reload once to pick up the new
// version; if that already happened in the last minute, let the boundary
// show its message instead of looping.
export function reloadOnStaleChunks() {
  window.addEventListener("vite:preloadError", (event) => {
    let last = 0
    try {
      last = Number(sessionStorage.getItem(RELOADED_AT) ?? 0)
    } catch {
      // Storage blocked: fall through to the boundary after one reload.
    }
    if (Date.now() - last < 60_000) return
    try {
      sessionStorage.setItem(RELOADED_AT, String(Date.now()))
    } catch {
      return
    }
    event.preventDefault()
    window.location.reload()
  })
}
