import { useEffect, useState, useSyncExternalStore } from "react"

import { STORAGE_PREFIX } from "@/lib/app"
import { cleanQuery } from "@/lib/catalogue"

// The last few things this browser searched for, kept on this device only
// (never sent anywhere). Shown when the search box opens empty.

const KEY = `${STORAGE_PREFIX}:recent-searches`
const MAX = 5

let snapshot: readonly string[] | null = null
const listeners = new Set<() => void>()

function read(): readonly string[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    if (!Array.isArray(data)) return []
    return data
      .filter((item): item is string => typeof item === "string")
      .map((item) => cleanQuery(item))
      .filter((item): item is string => item !== null)
      .slice(0, MAX)
  } catch {
    // Storage blocked (private mode) or damaged: behave as if empty.
    return []
  }
}

function write(items: readonly string[]) {
  snapshot = items
  try {
    localStorage.setItem(KEY, JSON.stringify(items))
  } catch {
    // Not saved, but this tab still shows it.
  }
  for (const listener of listeners) listener()
}

function getSnapshot() {
  snapshot ??= read()
  return snapshot
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  // Another tab changed the list.
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) {
      snapshot = null
      listener()
    }
  }
  window.addEventListener("storage", onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", onStorage)
  }
}

// Newest first, no repeats (ignoring capital letters), at most five.
export function rememberSearch(text: string) {
  const q = cleanQuery(text)
  if (!q) return
  const same = (item: string) => item.toLowerCase() === q.toLowerCase()
  write([q, ...getSnapshot().filter((item) => !same(item))].slice(0, MAX))
}

export function forgetSearches() {
  write([])
}

export function useRecentSearches() {
  return useSyncExternalStore(subscribe, getSnapshot, () => [])
}

// The value after it has stopped changing for `delay` ms: used to wait for a
// pause in typing before asking the server.
export function useDebounced<T>(value: T, delay: number) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return settled
}
