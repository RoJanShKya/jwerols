import { useEffect, useRef, useState } from "react"

import { usePrefersReducedMotion } from "@/lib/motion"

// A number that counts up or down to its new value instead of jumping, for a
// total that changes while the person is looking at it (the cart). The first
// value is shown as it is, and with reduced motion every change is instant.
export function useCountUp(target: number, duration = 500) {
  const reduced = usePrefersReducedMotion()
  const [shown, setShown] = useState(target)
  // Where the count is now, so a change in the middle of one carries on from
  // there instead of starting over.
  const current = useRef(target)

  useEffect(() => {
    if (reduced || current.current === target) {
      current.current = target
      return
    }
    const from = current.current
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration)
      // Fast at first, easing to a stop.
      const value = from + (target - from) * (1 - (1 - progress) ** 3)
      current.current = value
      setShown(value)
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, reduced, duration])

  return reduced ? target : Math.round(shown)
}
