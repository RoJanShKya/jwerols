import { useSyncExternalStore } from "react"

import { getMessage, subscribe } from "@/lib/announce"

export function LiveRegion() {
  const text = useSyncExternalStore(subscribe, getMessage)
  return (
    <p role="status" className="sr-only">
      {text}
    </p>
  )
}
