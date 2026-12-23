import { useEffect, useState, type RefObject } from "react"

// True once the element has scrolled into view (and stays true), for things
// that play their entrance when first seen. Without IntersectionObserver the
// element counts as seen straight away, so nothing stays hidden.
export function useSeen(ref: RefObject<Element | null>, amount = 0.2) {
  const [seen, setSeen] = useState(
    () => typeof IntersectionObserver === "undefined"
  )
  useEffect(() => {
    const element = ref.current
    if (seen || !element) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setSeen(true)
          observer.disconnect()
        }
      },
      { threshold: amount }
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, seen, amount])
  return seen
}
