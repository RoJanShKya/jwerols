import { useState, type ChangeEvent } from "react"
import {
  IMPORT_COLUMNS,
  IMPORT_MAX_CHARS,
  IMPORT_MAX_ROWS,
  type ImportApplied,
  type ImportPreview,
  type ImportRow,
} from "@shared/api"

import { FormAlert } from "@/components/form-field"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { PRODUCTS_API } from "@/features/admin/product-edit-helpers"
import { errorMessage, post } from "@/lib/api"
import { notify } from "@/lib/notify"
import { invalidate } from "@/lib/resource"

// Add or update products from a CSV file. The file is checked first and every
// problem is listed by line; nothing is saved until the file has none.

type Checked = { csv: string; fileName: string; preview: ImportPreview }

const ACTION_TEXT: Record<ImportRow["action"], string> = {
  create: "New draft",
  update: "Update",
  same: "No change",
}

function RowList({ rows }: { rows: ImportRow[] }) {
  // Problems first; a long file shows the first 100 lines of each kind.
  const shown = [
    ...rows.filter((r) => r.problems.length > 0),
    ...rows.filter((r) => r.problems.length === 0),
  ].slice(0, 100)
  return (
    <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border text-sm">
      {shown.map((row) => (
        <li key={row.line} className="px-3 py-2">
          <p className="font-medium">
            Line {row.line}: {row.sku || "(no SKU)"}
            {row.name ? `, ${row.name}` : ""}
          </p>
          {row.problems.length > 0 ? (
            <p className="text-destructive">{row.problems.join(" ")}</p>
          ) : (
            <p className="text-muted-foreground">
              {ACTION_TEXT[row.action]}
              {row.summary ? `: ${row.summary}` : ""}
            </p>
          )}
        </li>
      ))}
    </ul>
  )
}

function Summary({ preview }: { preview: ImportPreview }) {
  if (preview.fileProblems.length > 0) {
    return (
      <FormAlert>
        <ul className="list-disc pl-4">
          {preview.fileProblems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </FormAlert>
    )
  }
  const parts = [
    `${preview.creating} new`,
    `${preview.updating} to update`,
    `${preview.unchanged} unchanged`,
    preview.blocked > 0 ? `${preview.blocked} with problems` : null,
  ].filter(Boolean)
  return <p className="text-sm">{parts.join(", ")}.</p>
}

function importLabel(changes: number) {
  if (changes === 0) return "Import"
  return `Import ${changes} ${changes === 1 ? "product" : "products"}`
}

function ImportBody({ onClose }: { onClose: () => void }) {
  const [checked, setChecked] = useState<Checked | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    setError(null)
    setChecked(null)
    if (file.size > IMPORT_MAX_CHARS) {
      setError("That file is too large. Import up to 200 products at a time.")
      return
    }
    setBusy(true)
    try {
      const csv = await file.text()
      const preview = await post<ImportPreview>(
        `${PRODUCTS_API}/import/preview`,
        { csv }
      )
      setChecked({ csv, fileName: file.name, preview })
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    if (!checked) return
    setBusy(true)
    setError(null)
    try {
      const done = await post<ImportApplied>(`${PRODUCTS_API}/import`, {
        csv: checked.csv,
      })
      invalidate(PRODUCTS_API)
      notify(
        `${done.created} added as drafts, ${done.updated} updated`,
        done.skipped > 0
          ? {
              type: "info",
              description: `${done.skipped} ${done.skipped === 1 ? "product was" : "products were"} changed by someone else meanwhile and left as they are.`,
            }
          : undefined
      )
      onClose()
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  const preview = checked?.preview
  const changes = preview ? preview.creating + preview.updating : 0
  const canSave =
    preview !== undefined &&
    preview.fileProblems.length === 0 &&
    preview.blocked === 0 &&
    changes > 0

  return (
    <div className="space-y-4">
      <DialogHeader>
        <DialogTitle>Import products</DialogTitle>
        <DialogDescription>
          Up to {IMPORT_MAX_ROWS} products from a CSV file. A new SKU adds a
          draft. A SKU that exists only changes price, discounted price and stock.
          Export the list to get a file in the right shape.
        </DialogDescription>
      </DialogHeader>
      <p className="text-meta text-muted-foreground">
        Columns: {IMPORT_COLUMNS.join(", ")}. Only sku is needed to update; a
        new product needs name, category and price. An empty discounted price ends the
        sale.
      </p>
      <input
        type="file"
        accept=".csv,text/csv"
        aria-label="Choose a CSV file"
        onChange={(event) => void choose(event)}
        disabled={busy}
        className="block w-full text-sm file:mr-3 file:rounded-[10px] file:border file:bg-background file:px-3 file:py-1.5 file:text-sm file:font-medium"
      />
      {busy && <p className="text-sm text-muted-foreground">Checking…</p>}
      {checked && (
        <>
          <p className="text-sm font-medium">{checked.fileName}</p>
          <Summary preview={checked.preview} />
          {checked.preview.rows.length > 0 && (
            <RowList rows={checked.preview.rows} />
          )}
        </>
      )}
      {error && <FormAlert>{error}</FormAlert>}
      <DialogFooter>
        <Button onClick={() => void save()} disabled={busy || !canSave}>
          {busy && checked ? "Importing…" : importLabel(changes)}
        </Button>
      </DialogFooter>
    </div>
  )
}

export function ImportDialog({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>{open && <ImportBody onClose={onClose} />}</DialogContent>
    </Dialog>
  )
}
