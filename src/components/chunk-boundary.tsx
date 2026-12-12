import { Component, type ReactNode } from "react"
import { RotateCw } from "lucide-react"

import { EmptyState } from "@/components/states"
import { Button } from "@/components/ui/button"
import { APP_NAME, STORAGE_PREFIX } from "@/lib/app"

// Pages load their code on first visit. After a deploy an open tab may ask
// for files that no longer exist; instead of a blank app, say what happened
// and offer a reload. Resets when the route changes.
export class ChunkBoundary extends Component<
  { resetKey: string; children: ReactNode },
  { failed: boolean; key: string }
> {
  state = { failed: false, key: this.props.resetKey }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  static getDerivedStateFromProps(
    props: { resetKey: string },
    state: { failed: boolean; key: string }
  ) {
    return props.resetKey !== state.key
      ? { failed: false, key: props.resetKey }
      : null
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="mx-auto w-full max-w-3xl px-4 pt-8 sm:px-6">
        <div role="alert">
          <EmptyState
            icon={RotateCw}
            title={`${APP_NAME} was updated. Reload to continue.`}
            action={
              <Button
                variant="outline"
                onClick={() => window.location.reload()}
              >
                <RotateCw aria-hidden="true" />
                Reload
              </Button>
            }
          />
        </div>
      </div>
    )
  }
}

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
