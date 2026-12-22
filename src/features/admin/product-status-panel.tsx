import { useState } from "react"
import type {
  AdminProduct,
  BulkStatusResponse,
  ProductStatus,
} from "@shared/api"
import { Check, Circle } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { post } from "@/lib/api"
import { notify, notifyError } from "@/lib/notify"
import { invalidate } from "@/lib/resource"

// Where a product stands (draft, published, archived), what it still needs
// before it can go live, and the buttons that move it.

const API = "/api/admin/products"

const LABEL: Record<ProductStatus, string> = {
  draft: "Draft",
  active: "Published",
  archived: "Archived",
}
const DONE: Record<ProductStatus, string> = {
  draft: "Moved to draft",
  active: "Published",
  archived: "Archived",
}

function Need({ done, children }: { done: boolean; children: string }) {
  const Icon = done ? Check : Circle
  return (
    <li className="flex items-center gap-2 text-sm">
      <Icon
        aria-hidden="true"
        className={
          done ? "size-4 text-success" : "size-4 text-muted-foreground"
        }
      />
      <span className={done ? "" : "text-muted-foreground"}>{children}</span>
      <span className="sr-only">{done ? "done" : "still needed"}</span>
    </li>
  )
}

export function StatusPanel({
  product,
  dirty,
}: {
  product: AdminProduct
  dirty: boolean
}) {
  const [busy, setBusy] = useState(false)
  const hasDescription = product.description.trim() !== ""

  async function move(status: ProductStatus) {
    setBusy(true)
    try {
      const res = await post<BulkStatusResponse>(`${API}/status`, {
        ids: [product.id],
        status,
      })
      invalidate(API)
      const blocked = res.blocked[0]
      if (blocked) {
        notify("Not published", { type: "error", description: blocked.reason })
      } else {
        notify(DONE[status])
      }
    } catch (error) {
      notifyError("Couldn't change the status", error)
    } finally {
      setBusy(false)
    }
  }

  const status = product.status
  return (
    <section
      aria-label="Status"
      className="space-y-3 rounded-xl border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-medium">Status</h2>
        <Badge variant={status === "active" ? "default" : "secondary"}>
          {LABEL[status]}
        </Badge>
        <div className="ml-auto flex flex-wrap gap-2">
          {status !== "active" && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy || dirty}
              onClick={() => void move("active")}
            >
              Publish
            </Button>
          )}
          {status === "active" && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy || dirty}
              onClick={() => void move("draft")}
            >
              Unpublish
            </Button>
          )}
          {status !== "archived" && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy || dirty}
              onClick={() => void move("archived")}
            >
              Archive
            </Button>
          )}
        </div>
      </div>
      {dirty && (
        <p className="text-meta text-muted-foreground">
          Save your changes before changing the status.
        </p>
      )}
      {status !== "active" && (
        <ul aria-label="Needed to publish" className="space-y-1">
          <Need done={hasDescription}>Description</Need>
          <Need done={product.imageCount > 0}>
            {product.imageCount > 0
              ? `${product.imageCount} ${product.imageCount === 1 ? "photo" : "photos"}`
              : "A photo"}
          </Need>
        </ul>
      )}
    </section>
  )
}
