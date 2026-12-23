import type {
  AppliedEdit,
  BulkEditRequest,
  RestoreResponse,
  StockReason,
} from "@shared/api"

import { post } from "@/lib/api"
import { notify, notifyError } from "@/lib/notify"
import { invalidate } from "@/lib/resource"

// Pieces shared by the quick edit and the bulk edit of prices and stock.

export const PRODUCTS_API = "/api/admin/products"

export const REASON_LABELS: Record<StockReason, string> = {
  received: "Received new stock",
  sold: "Sold somewhere else",
  damaged: "Damaged or lost",
  returned: "Customer return",
  correction: "Correction",
}

/** A whole number from what was typed, or null. Allows a leading - or +
 *  only when `signed`. */
export function parseWhole(text: string, signed = false): number | null {
  const t = text.trim()
  const pattern = signed ? /^[+-]?\d{1,9}$/ : /^\d{1,9}$/
  return pattern.test(t) ? Number(t) : null
}

/** Puts every edited product back where it was, if it hasn't been changed
 *  again since. Says how it went. */
export async function undoEdits(applied: AppliedEdit[]) {
  try {
    const { restored, skipped } = await post<RestoreResponse>(
      `${PRODUCTS_API}/restore`,
      {
        items: applied.map((a) => ({
          id: a.id,
          ...a.before,
          updatedAt: a.updatedAt,
        })),
      }
    )
    invalidate(PRODUCTS_API)
    if (skipped === 0) notify("Change undone")
    else
      notify(restored === 0 ? "Nothing was undone" : "Change partly undone", {
        type: "info",
        description: `${skipped} ${skipped === 1 ? "product was" : "products were"} changed again since, so ${skipped === 1 ? "it was" : "they were"} left as they are.`,
      })
  } catch (error) {
    notifyError("Couldn't undo that", error)
  }
}

/** The toast after a save, with its Undo. */
export function announceEdits(
  applied: AppliedEdit[],
  skipped: number,
  unchanged: number
) {
  const parts = [
    skipped > 0 ? `${skipped} couldn't be changed` : null,
    unchanged > 0 ? `${unchanged} already had those values` : null,
  ].filter(Boolean)
  if (applied.length === 0) {
    notify("Nothing was changed", {
      type: "info",
      description: parts.join(", ") || undefined,
    })
    return
  }
  notify(
    `${applied.length} ${applied.length === 1 ? "product" : "products"} updated`,
    {
      description: parts.length ? `${parts.join(", ")}.` : undefined,
      action: { label: "Undo", onClick: () => void undoEdits(applied) },
    }
  )
}

export type { BulkEditRequest }
