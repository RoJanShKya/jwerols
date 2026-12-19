// One polite live region for the whole app, so short confirmations ("Copied")
// are announced without each button carrying its own status element.
// <LiveRegion /> (src/components/live-region.tsx) shows the message.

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

export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getMessage() {
  return message
}
