import { useCallback, useEffect, useState, useSyncExternalStore } from "react"

import { ApiRequestError, get } from "@/lib/api"

// A small shared cache for GET requests. Every component that reads the same
// path shares one entry, so a change made in one place (renaming an
// item, say) shows everywhere once it's invalidated.
// Data stays on screen while it reloads.

type Entry = {
  data?: unknown
  error?: ApiRequestError
  loading: boolean
}

const EMPTY: Entry = { loading: true }
const entries = new Map<string, Entry>()
const listeners = new Set<() => void>()
// How many mounted components read each path.
const readers = new Map<string, number>()
// The latest request per path, so a slow old response can't overwrite a newer one.
const inflight = new Map<string, Promise<void>>()

function emit() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function load(path: string) {
  const previous = entries.get(path)
  entries.set(path, { ...(previous ?? {}), loading: true })
  emit()
  const promise = get<unknown>(path).then(
    (data) => {
      if (inflight.get(path) !== promise) return
      inflight.delete(path)
      entries.set(path, { data, loading: false })
      emit()
    },
    (error: unknown) => {
      if (inflight.get(path) !== promise) return
      inflight.delete(path)
      entries.set(path, {
        data: entries.get(path)?.data,
        error:
          error instanceof ApiRequestError
            ? error
            : new ApiRequestError("Something went wrong. Try again.", 0),
        loading: false,
      })
      emit()
    }
  )
  inflight.set(path, promise)
  return promise
}

// Reload every cached path under one of the prefixes ("/api/items"
// covers "/api/items?archived=1" and "/api/items/x"). Paths nobody
// is looking at are dropped and load fresh next time.
export function invalidate(...prefixes: string[]) {
  for (const path of [...entries.keys()]) {
    const matches = prefixes.some(
      (prefix) =>
        path === prefix ||
        path.startsWith(`${prefix}/`) ||
        path.startsWith(`${prefix}?`)
    )
    if (!matches) continue
    if (readers.get(path)) void load(path)
    else entries.delete(path)
  }
}

// Put data in the cache directly (after a write returned the new value).
// Any GET still in flight for the path started before the write, so its
// answer is older: forget it, and load() will ignore it when it lands.
export function setResource<T>(path: string, data: T) {
  inflight.delete(path)
  entries.set(path, { data, loading: false })
  emit()
}

// Forget a path entirely (after deleting the thing it points at), so nothing
// refetches it and gets a 404.
export function dropResource(path: string) {
  inflight.delete(path)
  entries.delete(path)
  emit()
}

// Forget everything (after signing in or out), so no page shows the previous
// person's data. What is on screen right now loads again, because a page that
// is already open would never ask for it a second time.
export function resetResources() {
  inflight.clear()
  entries.clear()
  emit()
  for (const [path, count] of readers) if (count > 0) void load(path)
}

// What the cache holds for a path right now, if anything.
export function peekResource<T>(path: string) {
  return entries.get(path)?.data as T | undefined
}

export function updateResource<T>(path: string, update: (data: T) => T) {
  const entry = entries.get(path)
  if (entry?.data === undefined) return
  setResource(path, update(entry.data as T))
}

// `revalidate: false` is for many small readers of one list (a heart on each
// product): they use what is cached and only fetch when nothing is, so a
// reader appearing mid-update can't bring back an older answer.
export function useResource<T>(
  path: string | null,
  { revalidate = true }: { revalidate?: boolean } = {}
) {
  const entry = useSyncExternalStore(subscribe, () =>
    path ? (entries.get(path) ?? EMPTY) : EMPTY
  )

  useEffect(() => {
    if (!path) return
    readers.set(path, (readers.get(path) ?? 0) + 1)
    // Cached data shows at once; it's refreshed in the background.
    const cached = entries.get(path)?.data !== undefined
    if (!inflight.has(path) && (revalidate || !cached)) void load(path)
    return () => {
      readers.set(path, (readers.get(path) ?? 1) - 1)
    }
  }, [path, revalidate])

  const reload = useCallback(() => {
    if (path) void load(path)
  }, [path])

  return {
    data: entry.data as T | undefined,
    error: entry.error,
    // True only for the first load; reloads keep showing the old data.
    loading: entry.data === undefined && !entry.error,
    reloading: entry.loading,
    reload,
  }
}

// The last value that wasn't undefined: keeps old results on screen while a
// new search loads, instead of flashing a skeleton.
export function useLatest<T>(value: T | undefined) {
  const [latest, setLatest] = useState(value)
  if (value !== undefined && value !== latest) setLatest(value)
  return value ?? latest
}
