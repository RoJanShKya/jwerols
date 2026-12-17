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
function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  )
}

export function SearchButton() {
  const [open, setOpen] = useState(false)
  // Once opened the dialog stays mounted, so it can animate closed.
  const [wanted, setWanted] = useState(false)

  // Download the search box once the page has settled, so the first open (or
  // a quick "/" then typing) never waits for it.
  useEffect(() => {
    const warm = () => void loadDialog()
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
        onPointerEnter={() => void loadDialog()}
        onFocus={() => void loadDialog()}
        onClick={() => {
          setWanted(true)
          setOpen(true)
        }}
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
