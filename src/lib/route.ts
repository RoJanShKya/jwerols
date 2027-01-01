import { useEffect, useSyncExternalStore } from "react"

import { APP_NAME, STORAGE_PREFIX } from "@/lib/app"

// A tiny router: most apps have a handful of pages, so the browser's own
// history is enough. The server sends every path to index.html
// (wrangler.jsonc: not_found_handling "single-page-application").
// Add a route: a member of `Route`, a line in STATIC (or a case in
// parseRoute for /section/:id), a page in App.tsx and, for a section, NAV.

export type Route =
  | { name: "home" }
  // The catalogue: /shop (everything) or /shop/:category.
  | { name: "shop"; slug: string | null }
  // Search results: /search?q=gold+ring (the words live in the query string).
  | { name: "search" }
  // One product: /product/:slug.
  | { name: "product"; slug: string }
  | { name: "login" }
  | { name: "signup" }
  // The signed-in person's account: /account (the profile).
  | { name: "account" }
  // The saved products: /account/wishlist.
  | { name: "wishlist" }
  | { name: "welcome" }
  // Choose a new password (after an admin handed over a temporary one).
  | { name: "new-password" }
  // The admin area: /admin (today) and /admin/admins.
  | { name: "admin" }
  | { name: "admin-admins" }
  | { name: "admin-products" }
  // The product editor: /admin/products/new and /admin/products/:id.
  | { name: "admin-product-new" }
  | { name: "admin-product"; id: string }
  | { name: "admin-categories" }
  // The activity log: /admin/audit (filters live in the query string).
  | { name: "admin-audit" }
  | { name: "not-found" }

const STATIC: Record<string, Route> = {
  "/": { name: "home" },
  "/shop": { name: "shop", slug: null },
  "/search": { name: "search" },
  "/login": { name: "login" },
  "/signup": { name: "signup" },
  "/account": { name: "account" },
  "/account/wishlist": { name: "wishlist" },
  "/welcome": { name: "welcome" },
  "/new-password": { name: "new-password" },
  "/admin": { name: "admin" },
  "/admin/admins": { name: "admin-admins" },
  "/admin/products": { name: "admin-products" },
  "/admin/products/new": { name: "admin-product-new" },
  "/admin/categories": { name: "admin-categories" },
  "/admin/audit": { name: "admin-audit" },
}

export function parseRoute(pathname: string): Route {
  const path =
    pathname.length > 1 && pathname.endsWith("/")
      ? pathname.slice(0, -1)
      : pathname
  if (STATIC[path]) return STATIC[path]
  const [, section, param, extra, more] = path.split("/")
  if (
    section === "admin" &&
    param === "products" &&
    extra &&
    more === undefined &&
    /^[A-Za-z0-9_-]{1,64}$/.test(extra)
  ) {
    return { name: "admin-product", id: extra }
  }
  if (
    section === "product" &&
    param &&
    extra === undefined &&
    /^[a-z0-9-]{1,100}$/.test(param)
  ) {
    return { name: "product", slug: param }
  }
  if (
    section === "shop" &&
    param &&
    extra === undefined &&
    /^[a-z0-9-]{1,60}$/.test(param)
  ) {
    return { name: "shop", slug: param }
  }
  return { name: "not-found" }
}

const CHANGE = `${STORAGE_PREFIX}:navigate`

// Each history entry the app makes carries its position, so a refused
// Back/Forward can step back by the same amount instead of pushing a
// duplicate entry.
type HistoryState = { appIndex: number } | null
let index = (window.history.state as HistoryState)?.appIndex ?? 0
if (!(window.history.state as HistoryState)) {
  window.history.replaceState({ appIndex: index }, "")
}
// Set while we undo a refused move; the popstate it causes is ignored.
let undoing = false

// A page with unsaved changes registers a message here; leaving asks first.
let guard: string | null = null

function confirmLeave() {
  return !guard || window.confirm(guard)
}

window.addEventListener("popstate", (event) => {
  if (undoing) {
    undoing = false
    return
  }
  // A #fragment jump (menu anchors) has no app state: just re-render, and
  // keep the history position the app tracks.
  if (!(event.state as HistoryState)) {
    window.dispatchEvent(new Event(CHANGE))
    return
  }
  const next = (event.state as HistoryState)?.appIndex ?? 0
  if (next !== index && !confirmLeave()) {
    undoing = true
    window.history.go(index - next)
    return
  }
  index = next
  window.dispatchEvent(new Event(CHANGE))
})

function subscribe(listener: () => void) {
  window.addEventListener(CHANGE, listener)
  return () => window.removeEventListener(CHANGE, listener)
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname)
}

// The query string ("?sort=price-asc"), for pages that keep state in the URL.
export function useSearch(): string {
  return useSyncExternalStore(subscribe, () => window.location.search)
}

export function useRoute(): Route {
  // parseRoute returns new objects; callers compare fields, not identity.
  return parseRoute(usePath())
}

export function navigate(to: string, { replace = false } = {}) {
  const here = window.location.pathname + window.location.search
  if (to !== here) {
    if (!replace && !confirmLeave()) return
    if (replace) {
      window.history.replaceState({ appIndex: index }, "", to)
    } else {
      index += 1
      window.history.pushState({ appIndex: index }, "", to)
    }
    window.dispatchEvent(new Event(CHANGE))
  }
  if (!replace) window.scrollTo({ top: 0 })
}

// For <a href> links inside the app: navigate without a page reload, but let
// people open links in a new tab with a modifier key or middle click.
// A plain left click, not one that opens a new tab or window.
export function isPlainClick(event: React.MouseEvent<HTMLAnchorElement>) {
  return !(
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    event.currentTarget.target === "_blank"
  )
}

export function onLinkClick(event: React.MouseEvent<HTMLAnchorElement>) {
  if (!isPlainClick(event)) return
  event.preventDefault()
  navigate(
    event.currentTarget.pathname +
      event.currentTarget.search +
      event.currentTarget.hash
  )
}

// While `dirty`, closing the tab or leaving the page asks first.
export function useLeaveGuard(dirty: boolean, message: string) {
  useEffect(() => {
    if (!dirty) return
    guard = message
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => {
      if (guard === message) guard = null
      window.removeEventListener("beforeunload", onBeforeUnload)
    }
  }, [dirty, message])
}

export const TITLE_SUFFIX = ` · ${APP_NAME}`

// "Welcome · {{PROJECT_NAME}}"
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    document.title = title ? `${title}${TITLE_SUFFIX}` : APP_NAME
  }, [title])
}
