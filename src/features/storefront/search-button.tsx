import { Suspense, lazy, useEffect, useState, type ComponentType } from "react"
import { Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { navigate } from "@/lib/route"

// The header's search button. It also owns the shortcuts ("/" when you aren't
// typing, Ctrl or ⌘ K any time). The search box itself (and its library) is a
// separate chunk that loads the first time it is wanted: hovering or focusing
// the button starts the download, so opening feels instant.

function loadDialog() {
  return import("@/features/storefront/search-dialog")
}

type DialogProps = { open: boolean; onOpenChange: (open: boolean) => void }

// The chunk can't load (offline, or a deploy replaced it): the results page
// does the same job without it.
function SearchPageFallback({ onOpenChange }: DialogProps) {
  useEffect(() => {
    onOpenChange(false)
    navigate("/search")
  }, [onOpenChange])
  return null
}

const SearchDialog = lazy<ComponentType<DialogProps>>(() =>
  loadDialog().then(
    (module) => ({ default: module.SearchDialog }),
    () => ({ default: SearchPageFallback })
  )
)
// Inputs that take no typed text (a checkbox, a button) do not count: "/" can
// still open the search from them.
const NO_TEXT = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
])

function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target instanceof HTMLInputElement) return !NO_TEXT.has(target.type)
  return (
    target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
  )
}

// Starting the download early is a bonus: if it fails (offline), say nothing;
// opening the search then falls back to the results page.
const warmUp = () => void loadDialog().catch(() => undefined)

export function SearchButton() {
  const [open, setOpen] = useState(false)
  // Once opened the dialog stays mounted, so it can animate closed.
  const [wanted, setWanted] = useState(false)

  // Download the search box once the page has settled, so the first open (or
  // a quick "/" then typing) never waits for it.
  useEffect(() => {
    const warm = warmUp
    // Safari has no requestIdleCallback.
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(warm, { timeout: 4000 })
      return () => window.cancelIdleCallback(id)
    }
    const timer = window.setTimeout(warm, 2000)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const withKey = (event.metaKey || event.ctrlKey) && !event.altKey
      const slash =
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !isTyping(event.target)
      const combo = withKey && event.key.toLowerCase() === "k"
      if (!slash && !combo) return
      event.preventDefault()
      setWanted(true)
      setOpen(true)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  return (
    <>
      <Button
        variant="ghost"
        aria-label="Search"
        aria-keyshortcuts="/ Control+K Meta+K"
        title="Search (press /)"
        onPointerEnter={warmUp}
        onFocus={warmUp}
        onClick={() => {
          setWanted(true)
          setOpen(true)
        }}
        data-slide-skip="true"
        className="size-11 md:h-9 md:w-48 md:justify-start md:gap-2 md:border md:border-border md:px-2.5 md:font-normal md:text-muted-foreground md:hover:text-foreground lg:w-60"
      >
        <Search aria-hidden="true" />
        <span className="max-md:hidden">Search</span>
        <Kbd className="ml-auto max-lg:hidden" aria-hidden="true">
          /
        </Kbd>
      </Button>
      {wanted && (
        <Suspense fallback={null}>
          <SearchDialog open={open} onOpenChange={setOpen} />
        </Suspense>
      )}
    </>
  )
}
