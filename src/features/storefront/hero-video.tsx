import { useSyncExternalStore } from "react"

// A muted background video for the hero. It starts when the page opens and
// loops. It stays still (the poster image only) for people who ask their
// device for reduced motion or Data Saver.

const REDUCED = "(prefers-reduced-motion: reduce)"

function subscribe(onChange: () => void) {
  const query = window.matchMedia(REDUCED)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

const prefersReducedMotion = () => window.matchMedia(REDUCED).matches

function saveData() {
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection
  return connection?.saveData === true
}

export function HeroVideo({ src, poster }: { src: string; poster: string }) {
  const still =
    useSyncExternalStore(subscribe, prefersReducedMotion, () => false) ||
    saveData()

  return (
    <video
      src={src}
      poster={poster}
      autoPlay={!still}
      muted
      loop
      playsInline
      // Data Saver and reduced motion: don't download the 5 MB file.
      preload={still ? "none" : "auto"}
      aria-hidden="true"
      tabIndex={-1}
      className="absolute inset-0 size-full object-cover"
    />
  )
}
