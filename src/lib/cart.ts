import { useMemo, useSyncExternalStore } from "react"
import type { ProductCard } from "@shared/api"

// The cart lives in this browser (localStorage): it works signed out and
// needs no database. It is kept across reloads and shared between tabs, and
// it is not tied to a person, so it does not follow them to another device.
// A line keeps the name, photo and price it was added with; checkout, when
// it exists, must price the order again on the server.

const KEY = "jwerols-cart"
export const CART_LINE_LIMIT = 10

export type CartLine = {
  productId: string
  slug: string
  name: string
  imageUrl: string | null
  // What one costs now: the sale price when there is one.
  unitPrice: number
  // The price before the sale, shown struck through. Null when not on sale.
  wasPrice: number | null
  quantity: number
  // The most that can be bought at once (stock is checked again at checkout).
  max: number
}

const listeners = new Set<() => void>()
let lines: CartLine[] = read()
let openAt: string | null = null
// The last piece taken out of the cart, so the panel can offer Undo (a toast
// would sit behind the open panel and could not be reached).
let removed: { line: CartLine; index: number } | null = null

function isLine(value: unknown): value is CartLine {
  if (typeof value !== "object" || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.productId === "string" &&
    typeof v.slug === "string" &&
    typeof v.name === "string" &&
    (v.imageUrl === null || typeof v.imageUrl === "string") &&
    typeof v.unitPrice === "number" &&
    (v.wasPrice === null || typeof v.wasPrice === "number") &&
    Number.isInteger(v.quantity) &&
    Number.isInteger(v.max) &&
    (v.quantity as number) >= 1 &&
    (v.max as number) >= 1
  )
}

function read(): CartLine[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    return Array.isArray(parsed) ? parsed.filter(isLine) : []
  } catch {
    return []
  }
}

function emit() {
  for (const listener of listeners) listener()
}

function save(next: CartLine[]) {
  lines = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Storage is full or blocked: the cart still works until the tab closes.
  }
  emit()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY) return
    lines = read()
    emit()
  }
  window.addEventListener("storage", onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", onStorage)
  }
}

export type AddResult = "added" | "limit" | "sold-out"

// `available` is how many are left when the shop knows it is few.
export function addToCart(
  product: ProductCard,
  available: number | null = null
): AddResult {
  if (!product.inStock) return "sold-out"
  const max = Math.max(
    1,
    Math.min(CART_LINE_LIMIT, available ?? CART_LINE_LIMIT)
  )
  const sale = product.salePrice
  const existing = lines.find((line) => line.productId === product.id)
  if (existing) {
    if (existing.quantity >= existing.max) return "limit"
    save(
      lines.map((line) =>
        line === existing ? { ...line, quantity: line.quantity + 1 } : line
      )
    )
    return "added"
  }
  save([
    ...lines,
    {
      productId: product.id,
      slug: product.slug,
      name: product.name,
      imageUrl: product.imageUrl,
      unitPrice: sale ?? product.price,
      wasPrice: sale === null ? null : product.price,
      quantity: 1,
      max,
    },
  ])
  return "added"
}

export function setQuantity(productId: string, quantity: number) {
  save(
    lines.flatMap((line) => {
      if (line.productId !== productId) return [line]
      if (quantity < 1) return []
      return [{ ...line, quantity: Math.min(quantity, line.max) }]
    })
  )
}

export function removeFromCart(productId: string) {
  const line = lines.find((other) => other.productId === productId)
  if (line) removed = { line, index: lines.indexOf(line) }
  save(lines.filter((other) => other.productId !== productId))
}

// Puts the last removed line back where it was.
export function undoRemove() {
  const last = removed
  removed = null
  if (!last || lines.some((line) => line.productId === last.line.productId)) {
    emit()
    return
  }
  const next = [...lines]
  next.splice(Math.min(last.index, next.length), 0, last.line)
  save(next)
}

export function useRemoved() {
  return useSyncExternalStore(
    subscribe,
    () => removed,
    () => null
  )
}

export function useCart() {
  const current = useSyncExternalStore(
    subscribe,
    () => lines,
    () => []
  )
  return useMemo(
    () => ({
      lines: current,
      count: current.reduce((sum, line) => sum + line.quantity, 0),
      subtotal: current.reduce(
        (sum, line) => sum + line.unitPrice * line.quantity,
        0
      ),
    }),
    [current]
  )
}

// Which page the cart panel is open on (so going to another page closes it).
export function openCart(path: string) {
  openAt = path
  emit()
}

export function closeCart() {
  openAt = null
  removed = null
  emit()
}

export function useCartOpenAt() {
  return useSyncExternalStore(
    subscribe,
    () => openAt,
    () => null
  )
}
