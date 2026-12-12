import { useSyncExternalStore } from "react"

// One polite live region for the whole app, so short confirmations ("Copied")
// are announced without each button carrying its own status element.

let message = ""
let timer: number | undefined
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

export function announce(text: string) {
  // Clearing first makes a repeated message ("Copied" twice) announce again.
  message = ""
  emit()
  window.setTimeout(() => {
    message = text
    emit()
  }, 50)
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    message = ""
    emit()
  }, 4000)
}

export function LiveRegion() {
  const text = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => message
  )
  return (
    <p role="status" className="sr-only">
      {text}
    </p>
  )
}
