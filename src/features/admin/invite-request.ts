// "Invite an admin" can be asked for from the ⌘K palette on any admin page.
// The request is kept here (not in the address bar) so a link can never
// open the invite form by itself.
let requested = false
const listeners = new Set<() => void>()

export function requestInvite() {
  requested = true
  for (const listener of listeners) listener()
}

export function onInviteRequest(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// True once per request.
export function takeInviteRequest() {
  const was = requested
  requested = false
  return was
}
