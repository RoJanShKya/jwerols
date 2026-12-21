import { useSyncExternalStore, type CSSProperties } from "react"

// Motion system: see DESIGN_SYSTEM §15 and the tokens in src/index.css.

// Cards and rows settle into place (fade + 4 px, 300 ms). Off with reduced
// motion; the animation's `backwards` fill keeps them hidden until their turn.
export const ENTER = "motion-safe:animate-enter"

// A page or a block of content swapping in (fade only, 200 ms).
export const FADE = "motion-safe:animate-fade"
// Log in <-> create an account: the form leaves, then the other one arrives.
export const SWAP_IN = "motion-safe:animate-swap-in"
export const SWAP_OUT = "motion-safe:animate-swap-out"
export const SWAP_MS = 300

// A short stagger: 30 ms apart, and nothing waits more than 150 ms, so long
// lists never feel slow.
export function enterDelay(index: number): CSSProperties {
  return { animationDelay: `${Math.min(index, 5) * 30}ms` }
}

// True when the person asked their device for less motion. Things that move
// by themselves (a row that keeps sliding) stay still then.
const REDUCED = "(prefers-reduced-motion: reduce)"

function subscribeReduced(listener: () => void) {
  const query = window.matchMedia(REDUCED)
  query.addEventListener("change", listener)
  return () => query.removeEventListener("change", listener)
}

export function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED).matches,
    () => false
  )
}
