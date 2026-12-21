import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
} from "react"

import { onLinkClick } from "@/lib/route"
import { cn } from "@/lib/utils"

export type NavLink = { href: string; label: string; spa: boolean }

/** Put this on every link or button that should get the highlight. It sits
 *  above the highlight and lets it show through, and keeps a menu's button
 *  lit while its menu is open. */
export const SLIDE_ITEM =
  "relative z-10 hover:bg-transparent aria-expanded:bg-secondary dark:hover:bg-transparent"

// Where the highlight sits, and whether it is showing. `jump` is true for the
// first item after it was hidden, so it appears in place instead of flying
// in from wherever it was last.
type Box = {
  x: number
  y: number
  width: number
  height: number
  shown: boolean
  jump: boolean
}

const START: Box = { x: 0, y: 0, width: 0, height: 0, shown: false, jump: true }

// Long enough to cross the small gap between two neighbours without the
// highlight fading, short enough to fade soon after the pointer really leaves.
const HIDE_DELAY_MS = 120

// One soft highlight shared by everything inside it. It slides to whichever
// link or button the pointer or keyboard is on, then fades when it leaves.
// Links and buttons are found as they are used, so any new one inside gets
// the highlight without extra code; mark one with `data-slide-skip` (on it or
// a parent) to leave it out. Touch shows it while pressing. With reduced
// motion it appears in place without sliding.
export function SlideHighlight({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  const [box, setBox] = useState(START)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  function show(container: HTMLElement, target: EventTarget | null) {
    window.clearTimeout(timer.current)
    const item =
      target instanceof Element && !target.closest("[data-slide-skip]")
        ? target.closest<HTMLElement>("a, button")
        : null
    if (!item || !container.contains(item)) return hideSoon()
    const from = container.getBoundingClientRect()
    const to = item.getBoundingClientRect()
    setBox((before) => ({
      x: to.left - from.left - container.clientLeft,
      y: to.top - from.top - container.clientTop,
      width: to.width,
      height: to.height,
      shown: true,
      jump: !before.shown,
    }))
  }

  function hideSoon() {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(
      () => setBox((before) => ({ ...before, shown: false })),
      HIDE_DELAY_MS
    )
  }

  function onPointer(event: PointerEvent<HTMLDivElement>) {
    show(event.currentTarget, event.target)
  }
  function onFocus(event: FocusEvent<HTMLDivElement>) {
    // Only for the keyboard: a mouse click already has the pointer highlight.
    if (event.target.matches(":focus-visible")) {
      show(event.currentTarget, event.target)
    }
  }
  function onBlur(event: FocusEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget)) hideSoon()
  }

  return (
    <div
      className={cn("relative", className)}
      onPointerOver={onPointer}
      onPointerDown={onPointer}
      onPointerLeave={hideSoon}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-0 left-0 rounded-lg bg-secondary ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
          box.shown ? "opacity-100" : "opacity-0",
          box.jump
            ? "transition-opacity duration-150"
            : "transition-[transform,width,height,opacity] duration-300"
        )}
        style={{
          width: box.width,
          height: box.height,
          transform: `translate(${box.x}px, ${box.y}px)`,
        }}
      />
      {children}
    </div>
  )
}

// The page links as a list. Put it inside a SlideHighlight, which adds the
// highlight; the hovered link's text gets stronger to match.
export function SlidingNav({
  links,
  onNavigate,
  className,
  linkClassName,
}: {
  links: readonly NavLink[]
  /** Called after a link is chosen, for example to close the phone menu. */
  onNavigate?: () => void
  className?: string
  linkClassName?: string
}) {
  return (
    <ul className={className}>
      {links.map(({ href, label, spa }) => (
        <li key={href}>
          <a
            href={href}
            onClick={(event) => {
              if (spa) onLinkClick(event)
              onNavigate?.()
            }}
            className={cn(
              "relative z-10 flex items-center rounded-lg px-3 text-sm transition-colors duration-200 outline-none hover:text-foreground focus-visible:text-foreground focus-visible:ring-3 focus-visible:ring-ring motion-reduce:transition-none",
              linkClassName
            )}
          >
            {label}
          </a>
        </li>
      ))}
    </ul>
  )
}
