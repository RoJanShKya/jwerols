import { useEffect, useRef } from "react"

import { announce } from "@/components/live-region"
import { TITLE_SUFFIX } from "@/lib/route"

// After an in-app navigation, focus would otherwise fall back to <body>
// (the link that was clicked is gone). Move it to the new page's h1 so
// keyboard and screen reader users start at the top of the new page
// (WCAG 2.4.3). Rules:
// - never on the first load;
// - only when focus was lost: if something already took it (a text box
//   after sending, a sidebar link that is
//   still there), leave it alone and just announce the page;
// - wait for the h1, since pages load their code and data first.
export function useRouteFocus(path: string) {
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    let frame = 0
    let tries = 0
    let placed: HTMLElement | null = null
    function lost() {
      const active = document.activeElement
      return !active || active === document.body
    }
    // Keeps watching for a few seconds: a loading page's h1 ("Loading
    // …") is replaced when the data arrives, which drops focus again.
    function tick() {
      const active = document.activeElement
      if (!lost() && active !== placed) {
        // Someone else moved focus (a text box, a click, Tab): stop. If we
        // never placed it, just say where we are.
        if (!placed) announcePage()
        return
      }
      const main = document.getElementById("main")
      if (lost()) {
        const heading = main?.querySelector("h1")
        if (heading) {
          if (!heading.hasAttribute("tabindex"))
            heading.setAttribute("tabindex", "-1")
          heading.focus({ preventScroll: true })
          placed = heading
        }
      }
      // Up to about four seconds (slow pages load code and data first).
      if (++tries < 240) {
        frame = requestAnimationFrame(tick)
      } else if (lost() && main) {
        main.setAttribute("tabindex", "-1")
        main.focus({ preventScroll: true })
      }
    }
    // Let the new page render (and anything that moves focus itself run).
    const timer = window.setTimeout(() => {
      frame = requestAnimationFrame(tick)
    }, 80)
    return () => {
      window.clearTimeout(timer)
      cancelAnimationFrame(frame)
    }
  }, [path])
}

function announcePage() {
  const title = document.title.endsWith(TITLE_SUFFIX)
    ? document.title.slice(0, -TITLE_SUFFIX.length)
    : document.title
  if (title) announce(title)
}
