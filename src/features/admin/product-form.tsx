import { useState, type FormEvent } from "react"
import type { AdminProduct, StockReason } from "@shared/api"

import { FormAlert } from "@/components/form-field"
import { Button } from "@/components/ui/button"
import { buttonVariants } from "@/components/ui/button-variants"
import { parseWhole } from "@/features/admin/product-edit-helpers"
import {
  EMPTY,
  categoryOptions,
  check,
  fromProduct,
  sameValues,
  toBody,
  type Errors,
  type Values,
} from "@/features/admin/product-form-helpers"
import {
  BasicsSection,
  DetailsSection,
  PricingSection,
  SearchSection,
  ShowcaseSection,
} from "@/features/admin/product-form-sections"
import { ProductPhotos } from "@/features/admin/product-photos"
import {
  NewProductPhotos,
  uploadDraftPhotos,
  type DraftPhoto,
} from "@/features/admin/product-photos-new"
import { StatusPanel } from "@/features/admin/product-status-panel"
import { errorMessage, post, put } from "@/lib/api"
import { notify } from "@/lib/notify"
import { invalidate } from "@/lib/resource"
import { navigate, useLeaveGuard } from "@/lib/route"
import type { AdminCategory } from "@shared/api"

// The product form: add a draft, or change every field of one product.

const API = "/api/admin/products"
const LIST = "/admin/products"

// The field to put the cursor in when a save is refused.
const FIELD_ID: Record<keyof Values, string> = {
  name: "p-name",
  sku: "p-sku",
  slug: "p-slug",
  description: "p-description",
  categoryId: "p-category",
  price: "p-price",
  salePrice: "p-sale",
  stock: "p-stock",
  material: "p-material",
  color: "p-color",
  size: "p-size",
  isFeatured: "p-featured",
  isBestseller: "p-bestseller",
  seoTitle: "p-seo-title",
  seoDescription: "p-seo-description",
}

function focusFirst(errors: Errors) {
  const first = (Object.keys(FIELD_ID) as (keyof Values)[]).find(
    (key) => errors[key]
  )
  if (first) document.getElementById(FIELD_ID[first])?.focus()
}

export function ProductForm({
  product,
  categories,
}: {
  /** The product being edited; null for a new one. */
  product: AdminProduct | null
  categories: AdminCategory[]
}) {
  const initial = product ? fromProduct(product) : EMPTY
  const [values, setValues] = useState<Values>(initial)
  const [reason, setReason] = useState<StockReason>("correction")
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Photos picked for a new product; they are sent once it is added.
  const [drafts, setDrafts] = useState<DraftPhoto[]>([])
  const [progress, setProgress] = useState<string | null>(null)

  const dirty = !sameValues(values, initial) || drafts.length > 0
  useLeaveGuard(dirty, "You have unsaved changes. Leave without saving?")

  const errors = check(values)
  if (product && values.slug === "") errors.slug = "Enter a web address."
  const set =
    <K extends keyof Values>(key: K) =>
    (value: Values[K]) =>
      setValues((prev) => ({ ...prev, [key]: value }))

  async function save(event: FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    if (Object.keys(errors).length > 0) {
      focusFirst(errors)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const body = toBody(values)
      if (product) {
        await put<AdminProduct>(`${API}/${product.id}`, {
          ...body,
          reason,
          updatedAt: product.updatedAt,
        })
        invalidate(API)
        notify("Product saved")
      } else {
        const made = await post<AdminProduct>(API, body)
        invalidate(API)
        const sent = await uploadDraftPhotos(
          made.id,
          values.name,
          drafts,
          (done) =>
            setProgress(`Adding photo ${done + 1} of ${drafts.length}…`)
        )
        if (drafts.length > 0) {
          invalidate(API)
          invalidate(`${API}/${made.id}`)
          invalidate(`${API}/${made.id}/images`)
        }
        if (sent.problem) {
          notify("Product added, but some photos did not upload", {
            type: "error",
            description: `${sent.done} of ${drafts.length} photos were added. ${sent.problem} Add the rest here.`,
          })
        } else {
          notify("Product added as a draft", {
            description: "Add a description, then publish it from its page.",
          })
        }
        // A replace never asks about unsaved changes, and the form is gone
        // once the route changes, which lets its guard go.
        navigate(`${LIST}/${made.id}`, { replace: true })
      }
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const shown = submitted ? errors : {}
  const stockChanged =
    product !== null && parseWhole(values.stock) !== product.stock
  return (
    <div className="space-y-4">
      {product && <StatusPanel product={product} dirty={dirty} />}
      {/* Photos save on their own, so they sit outside the form: Enter in a
          description box must not save the product. */}
      {product ? (
        <ProductPhotos productId={product.id} productName={product.name} />
      ) : (
        <NewProductPhotos
          photos={drafts}
          onChange={setDrafts}
          disabled={busy}
        />
      )}
      <form onSubmit={save} noValidate className="space-y-4">
        <BasicsSection
          values={values}
          set={set}
          errors={shown}
          categories={categoryOptions(categories)}
        />
        <ShowcaseSection values={values} set={set} errors={shown} />
        <PricingSection
          values={values}
          set={set}
          errors={shown}
          stockChanged={stockChanged}
          reason={reason}
          onReason={setReason}
        />
        <DetailsSection values={values} set={set} errors={shown} />
        <SearchSection values={values} set={set} errors={shown} />
        {progress && (
          <p role="status" className="text-sm text-muted-foreground">
            {progress}
          </p>
        )}
        {error && <FormAlert>{error}</FormAlert>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : product ? "Save changes" : "Add product"}
          </Button>
          <a
            href={LIST}
            onClick={(event) => {
              event.preventDefault()
              navigate(LIST)
            }}
            className={buttonVariants({ variant: "ghost" })}
          >
            {dirty ? "Cancel" : "Back to products"}
          </a>
        </div>
      </form>
    </div>
  )
}
