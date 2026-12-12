import { useRef, useState, useSyncExternalStore } from "react"
import { Pause, Play } from "lucide-react"

import { Button } from "@/components/ui/button"

// A muted background video for the hero. It starts when the page opens and
// loops. It stays still (the poster image only) for people who ask their
// device for reduced motion or Data Saver, and everyone gets a Pause button
// (WCAG 2.2.2: moving content that lasts over 5 seconds needs one).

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
  const video = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)

  function toggle() {
    const element = video.current
    if (!element) return
    if (element.paused) void element.play().catch(() => undefined)
    else element.pause()
  }

  return (
    <>
      <video
        ref={video}
        src={src}
        poster={poster}
        autoPlay={!still}
        muted
        loop
        playsInline
        // Data Saver and reduced motion: don't download the 5 MB file until
        // the person presses Play.
        preload={still ? "none" : "auto"}
        aria-hidden="true"
        tabIndex={-1}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="absolute inset-0 size-full object-cover"
      />
      <Button
        type="button"
        size="icon"
        variant="ghost"
        onClick={toggle}
        aria-label={
          playing ? "Pause background video" : "Play background video"
        }
        className="absolute right-3 bottom-3 z-10 size-11 bg-scrim/60 text-on-scrim hover:bg-scrim/80 hover:text-on-scrim"
      >
        {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
      </Button>
    </>
  )
}
