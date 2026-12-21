import { useEffect } from "react"

// "/#about": after the page for that path has drawn, scroll to the element
// with that id. Pages load code and data first, so it keeps looking for a
// short while. Also covers opening such an address directly.
export function useHashScroll(path: string) {
  useEffect(() => {
    let id = window.location.hash.slice(1)
    try {
      id = decodeURIComponent(id)
    } catch {
      return
    }
    if (!id) return
    let frame = 0
    let tries = 0
    function tick() {
      const target = document.getElementById(id)
      if (target) {
        target.scrollIntoView()
      } else if (++tries < 120) {
        frame = requestAnimationFrame(tick)
      }
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [path])
}
