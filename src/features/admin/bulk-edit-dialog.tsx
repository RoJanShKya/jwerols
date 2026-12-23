import { useState, type FormEvent } from "react"
import {
  STOCK_REASONS,
  type BulkEditApplied,
  type BulkEditPreview,
  type BulkEditRequest,
  type Money,
  type StockReason,
} from "@shared/api"

import { FormAlert, FormField } from "@/components/form-field"
import { FormSelect } from "@/components/form-select"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  PRODUCTS_API,
  REASON_LABELS,
  announceEdits,
  parseWhole,
} from "@/features/admin/product-edit-helpers"
import { errorMessage, post } from "@/lib/api"
import { formatNpr } from "@/lib/catalogue"
import { invalidate } from "@/lib/resource"

// Change the price, discounted price or stock of the chosen products together.
// Step 1 asks what to change, step 2 shows each product before and after,
// and only "Apply" saves. One Undo then puts them all back.

type Form = {
  priceMode: "" | "set" | "add" | "percent"
  price: string
  saleMode: "" | "set" | "percentOff" | "clear"
  sale: string
  stockMode: "" | "set" | "add"
  stock: string
  reason: StockReason
}

const EMPTY: Form = {
  priceMode: "",
  price: "",
  saleMode: "",
  sale: "",
  stockMode: "",
  stock: "",
  reason: "correction",
}

const PRICE_MODES = {
  set: "Set to",
  add: "Add or subtract",
  percent: "Change by percent",
} as const
const SALE_MODES = {
  set: "Set to",
  percentOff: "Percent off the price",
  clear: "Remove the sale",
} as const
const STOCK_MODES = { set: "Set to", add: "Add or subtract" } as const

type Built =
  | { ok: true; ops: Omit<BulkEditRequest, "ids"> }
  | {
      ok: false
      errors: Partial<Record<"price" | "sale" | "stock" | "any", string>>
    }

const NUMBER_HELP = "Enter a whole number."

/** What was asked for, or what is wrong with it. */
function build(form: Form): Built {
  const ops: Omit<BulkEditRequest, "ids"> = {}
  const errors: Record<string, string> = {}
  if (form.priceMode) {
    const value = parseWhole(form.price, form.priceMode !== "set")
    if (value === null) errors.price = NUMBER_HELP
    else ops.price = { mode: form.priceMode, value }
  }
  if (form.saleMode === "clear") ops.salePrice = { mode: "clear" }
  else if (form.saleMode) {
    const value = parseWhole(form.sale)
    if (value === null) errors.sale = NUMBER_HELP
    else ops.salePrice = { mode: form.saleMode, value }
  }
  if (form.stockMode) {
    const value = parseWhole(form.stock, form.stockMode === "add")
    if (value === null) errors.stock = NUMBER_HELP
    else {
      ops.stock = { mode: form.stockMode, value }
      ops.reason = form.reason
    }
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors }
  if (!ops.price && !ops.salePrice && !ops.stock) {
    return {
      ok: false,
      errors: { any: "Choose at least one thing to change." },
    }
  }
  return { ok: true, ops }
}

function ModeRow({
  id,
  label,
  modes,
  mode,
  value,
  error,
  needsValue,
  onMode,
  onValue,
}: {
  id: string
  label: string
  modes: Record<string, string>
  mode: string
  value: string
  error?: string
  needsValue: boolean
  onMode: (mode: string) => void
  onValue: (value: string) => void
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-mode`} className="text-sm font-medium">
          {label}
        </label>
        <FormSelect
          id={`${id}-mode`}
          value={mode}
          onChange={(event) => onMode(event.target.value)}
        >
          <option value="">Leave as it is</option>
          {Object.entries(modes).map(([key, text]) => (
            <option key={key} value={key}>
              {text}
            </option>
          ))}
        </FormSelect>
      </div>
      {mode && needsValue && (
        <FormField
          id={`${id}-value`}
          label="Amount"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          onChange={onValue}
          error={error}
        />
      )}
    </div>
  )
}

function ChangeForm({
  count,
  busy,
  error,
  onSubmit,
}: {
  count: number
  busy: boolean
  error: string | null
  onSubmit: (ops: Omit<BulkEditRequest, "ids">) => void
}) {
  const [form, setForm] = useState<Form>(EMPTY)
  const [submitted, setSubmitted] = useState(false)
  const built = build(form)
  const errors = built.ok ? {} : built.errors
  const set =
    <K extends keyof Form>(key: K) =>
    (value: string) =>
      setForm((prev) => ({ ...prev, [key]: value }))

  function submit(event: FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    if (built.ok) onSubmit(built.ops)
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>Edit prices and stock</DialogTitle>
        <DialogDescription>
          {count} {count === 1 ? "product" : "products"} chosen. You will see
          every change before it is saved.
        </DialogDescription>
      </DialogHeader>
      <ModeRow
        id="bulk-price"
        label="Price"
        modes={PRICE_MODES}
        mode={form.priceMode}
        value={form.price}
        needsValue
        error={submitted ? errors.price : undefined}
        onMode={set("priceMode")}
        onValue={set("price")}
      />
      <ModeRow
        id="bulk-sale"
        label="Discounted price"
        modes={SALE_MODES}
        mode={form.saleMode}
        value={form.sale}
        needsValue={form.saleMode !== "clear"}
        error={submitted ? errors.sale : undefined}
        onMode={set("saleMode")}
        onValue={set("sale")}
      />
      <ModeRow
        id="bulk-stock"
        label="In stock"
        modes={STOCK_MODES}
        mode={form.stockMode}
        value={form.stock}
        needsValue
        error={submitted ? errors.stock : undefined}
        onMode={set("stockMode")}
        onValue={set("stock")}
      />
      {form.stockMode && (
        <div className="flex flex-col gap-2">
          <label htmlFor="bulk-reason" className="text-sm font-medium">
            Why did stock change?
          </label>
          <FormSelect
            id="bulk-reason"
            value={form.reason}
            onChange={(event) => set("reason")(event.target.value)}
          >
            {STOCK_REASONS.map((value) => (
              <option key={value} value={value}>
                {REASON_LABELS[value]}
              </option>
            ))}
          </FormSelect>
        </div>
      )}
      {submitted && errors.any && <FormAlert>{errors.any}</FormAlert>}
      {error && <FormAlert>{error}</FormAlert>}
      <DialogFooter>
        <Button type="submit" disabled={busy}>
          {busy ? "Checking…" : "Preview changes"}
        </Button>
      </DialogFooter>
    </form>
  )
}

function moneyText(before: Money, after: Money) {
  const parts: string[] = []
  if (before.price !== after.price) {
    parts.push(`Price ${formatNpr(before.price)} to ${formatNpr(after.price)}`)
  }
  if (before.salePrice !== after.salePrice) {
    const show = (v: number | null) => (v === null ? "none" : formatNpr(v))
    parts.push(`Discounted price ${show(before.salePrice)} to ${show(after.salePrice)}`)
  }
  if (before.stock !== after.stock) {
    parts.push(`Stock ${before.stock} to ${after.stock}`)
  }
  return parts.length > 0 ? parts.join(". ") : "No change"
}

function PreviewStep({
  preview,
  busy,
  error,
  onBack,
  onApply,
}: {
  preview: BulkEditPreview
  busy: boolean
  error: string | null
  onBack: () => void
  onApply: () => void
}) {
  return (
    <div className="space-y-4">
      <DialogHeader>
        <DialogTitle>Check the changes</DialogTitle>
        <DialogDescription>
          {preview.changing} will change
          {preview.blocked > 0 ? `, ${preview.blocked} can't be changed` : ""}
          {preview.unchanged > 0
            ? `, ${preview.unchanged} already have those values`
            : ""}
          .
        </DialogDescription>
      </DialogHeader>
      <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border text-sm">
        {preview.items.map((item) => (
          <li key={item.id} className="px-3 py-2">
            <p className="font-medium">{item.name}</p>
            <p className="text-muted-foreground">{item.sku}</p>
            {item.problems.length > 0 ? (
              <p className="text-destructive">{item.problems.join(" ")}</p>
            ) : (
              <p>{moneyText(item.before, item.after)}</p>
            )}
          </li>
        ))}
      </ul>
      {error && <FormAlert>{error}</FormAlert>}
      <DialogFooter>
        <Button variant="outline" onClick={onBack} disabled={busy}>
          Back
        </Button>
        <Button onClick={onApply} disabled={busy || preview.changing === 0}>
          {busy
            ? "Saving…"
            : `Apply to ${preview.changing} ${preview.changing === 1 ? "product" : "products"}`}
        </Button>
      </DialogFooter>
    </div>
  )
}

function BulkEditFlow({
  ids,
  onClose,
}: {
  ids: string[]
  onClose: (saved: boolean) => void
}) {
  // The preview and the changes it was made for belong together.
  const [checked, setChecked] = useState<{
    preview: BulkEditPreview
    ops: Omit<BulkEditRequest, "ids">
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function check(next: Omit<BulkEditRequest, "ids">) {
    setBusy(true)
    setError(null)
    try {
      const preview = await post<BulkEditPreview>(
        `${PRODUCTS_API}/bulk-edit/preview`,
        { ids, ...next }
      )
      setChecked({ preview, ops: next })
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  async function apply() {
    if (!checked) return
    setBusy(true)
    setError(null)
    try {
      const result = await post<BulkEditApplied>(`${PRODUCTS_API}/bulk-edit`, {
        ids,
        ...checked.ops,
      })
      invalidate(PRODUCTS_API)
      announceEdits(result.applied, result.skipped.length, result.unchanged)
      onClose(true)
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return checked ? (
    <PreviewStep
      preview={checked.preview}
      busy={busy}
      error={error}
      onBack={() => {
        setChecked(null)
        setError(null)
      }}
      onApply={() => void apply()}
    />
  ) : (
    <ChangeForm
      count={ids.length}
      busy={busy}
      error={error}
      onSubmit={(next) => void check(next)}
    />
  )
}

export function BulkEditDialog({
  ids,
  onClose,
}: {
  /** The chosen products; null keeps the dialog closed. */
  ids: string[] | null
  onClose: (saved: boolean) => void
}) {
  return (
    <Dialog
      open={ids !== null}
      onOpenChange={(open) => !open && onClose(false)}
    >
      <DialogContent>
        {ids && <BulkEditFlow ids={ids} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}
