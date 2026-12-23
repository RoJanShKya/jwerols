import { useState, type FormEvent } from "react"
import {
  LIMITS,
  MAX_STOCK,
  STOCK_REASONS,
  type AdminProductRow,
  type BulkEditApplied,
  type QuickEditRequest,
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
import { errorMessage, patch } from "@/lib/api"
import { invalidate } from "@/lib/resource"

// Change one product's price, sale price and stock without opening an editor.

type Values = { price: string; sale: string; stock: string }
type Errors = { price?: string; sale?: string; stock?: string }

function check(values: Values): { errors: Errors; ok: boolean } {
  const price = parseWhole(values.price)
  const sale = values.sale.trim() === "" ? null : parseWhole(values.sale)
  const stock = parseWhole(values.stock)
  const errors: Errors = {}
  if (price === null || price < 1 || price > LIMITS.maxPrice) {
    errors.price = "Enter a whole number of rupees, at least 1."
  }
  if (values.sale.trim() !== "") {
    if (sale === null || sale < 1)
      errors.sale = "Enter a whole number, or leave it empty."
    else if (price !== null && sale >= price) {
      errors.sale = "The discounted price must be lower than the price."
    }
  }
  if (stock === null || stock > MAX_STOCK) {
    errors.stock = "Enter a whole number, 0 or more."
  }
  return { errors, ok: Object.keys(errors).length === 0 }
}

/** Only the fields that differ from the product. */
function changes(product: AdminProductRow, values: Values) {
  const body: Omit<QuickEditRequest, "updatedAt" | "reason"> = {}
  const price = parseWhole(values.price)
  const sale = values.sale.trim() === "" ? null : parseWhole(values.sale)
  const stock = parseWhole(values.stock)
  if (price !== null && price !== product.price) body.price = price
  if (sale !== product.salePrice) body.salePrice = sale
  if (stock !== null && stock !== product.stock) body.stock = stock
  return body
}

function QuickEditForm({
  product,
  onClose,
}: {
  product: AdminProductRow
  onClose: () => void
}) {
  const [values, setValues] = useState<Values>({
    price: String(product.price),
    sale: product.salePrice === null ? "" : String(product.salePrice),
    stock: String(product.stock),
  })
  const [reason, setReason] = useState<StockReason>("correction")
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (key: keyof Values) => (value: string) =>
    setValues((prev) => ({ ...prev, [key]: value }))
  const { errors, ok } = check(values)
  const stockChanged = parseWhole(values.stock) !== product.stock

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    if (!ok) return
    const body = changes(product, values)
    if (Object.keys(body).length === 0) {
      onClose()
      return
    }
    setBusy(true)
    setError(null)
    try {
      const result = await patch<BulkEditApplied>(
        `${PRODUCTS_API}/${product.id}`,
        { ...body, reason, updatedAt: product.updatedAt }
      )
      invalidate(PRODUCTS_API)
      announceEdits(result.applied, 0, result.unchanged)
      onClose()
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>Edit price and stock</DialogTitle>
        <DialogDescription>
          {product.name} ({product.sku})
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          id="quick-price"
          label="Price (NPR)"
          inputMode="numeric"
          autoComplete="off"
          value={values.price}
          onChange={set("price")}
          error={submitted ? errors.price : undefined}
        />
        <FormField
          id="quick-sale"
          label="Discounted price (NPR)"
          optional
          inputMode="numeric"
          autoComplete="off"
          value={values.sale}
          onChange={set("sale")}
          error={submitted ? errors.sale : undefined}
        />
      </div>
      <FormField
        id="quick-stock"
        label="In stock"
        inputMode="numeric"
        autoComplete="off"
        value={values.stock}
        onChange={set("stock")}
        error={submitted ? errors.stock : undefined}
      />
      {stockChanged && (
        <div className="flex flex-col gap-2">
          <label htmlFor="quick-reason" className="text-sm font-medium">
            Why did stock change?
          </label>
          <FormSelect
            id="quick-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value as StockReason)}
          >
            {STOCK_REASONS.map((value) => (
              <option key={value} value={value}>
                {REASON_LABELS[value]}
              </option>
            ))}
          </FormSelect>
        </div>
      )}
      {error && <FormAlert>{error}</FormAlert>}
      <DialogFooter>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save changes"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function QuickEditDialog({
  product,
  onClose,
}: {
  product: AdminProductRow | null
  onClose: () => void
}) {
  return (
    <Dialog open={product !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {product && (
          // A new form for each product and each saved revision.
          <QuickEditForm
            key={`${product.id}:${product.updatedAt}`}
            product={product}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
