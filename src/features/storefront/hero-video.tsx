import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { Play } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

// A muted background video for the hero. It starts when the page opens and
// loops. It stays still (the poster image only) for people who ask their
// device for reduced motion or Data Saver. When the browser won't start it on
// its own (reduced motion, Low Power Mode), a Play button appears so the
// person can start it; once it plays, the button is gone.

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

export function HeroVideo({
  src,
  poster,
  className,
}: {
  src: string
  poster: string
  className?: string
}) {
  const still =
    useSyncExternalStore(subscribe, prefersReducedMotion, () => false) ||
    saveData()
  const video = useRef<HTMLVideoElement>(null)
  // True once the browser has refused to start the video on its own.
  const [refused, setRefused] = useState(false)
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    const element = video.current
    if (!element || still) return
    // React sets `muted` as a property, not an attribute, and iPhone and iPad
    // Safari only autoplay when the attribute is there.
    element.defaultMuted = true
    element.muted = true
    element.setAttribute("muted", "")

    // Where the browser still refuses (Low Power Mode on iOS), start the video
    // on the first tap, click or key press. iOS only counts a finished tap
    // (touchend, click) as a go-ahead, not the moment a finger lands.
    const events = ["touchend", "pointerup", "click", "keydown"] as const
    const stop = () => events.forEach((e) => window.removeEventListener(e, go))
    function go() {
      void element?.play().then(stop, () => undefined)
    }
    element.play().catch(() => {
      setRefused(true)
      events.forEach((e) => window.addEventListener(e, go, { passive: true }))
    })
    return stop
  }, [still])

  function start() {
    void video.current?.play().catch(() => undefined)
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
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className={cn("size-full object-cover", className)}
      />
      {(still || refused) && !playing && (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          onClick={start}
          aria-label="Play background video"
          className="absolute right-3 bottom-3 z-20 size-11 bg-scrim/60 text-on-scrim hover:bg-scrim/80 hover:text-on-scrim"
        >
          <Play aria-hidden="true" />
        </Button>
      )}
    </>
  )
}
