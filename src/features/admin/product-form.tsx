import { useState, type FormEvent } from "react"
import type { AdminProduct, StockReason } from "@shared/api"
import { Copy, History } from "lucide-react"

import { FormAlert } from "@/components/form-field"
import { Button } from "@/components/ui/button"
import { buttonVariants } from "@/components/ui/button-variants"
import { parseWhole } from "@/features/admin/product-edit-helpers"
import {
  check,
  emptyForm,
  fromProduct,
  rememberCategory,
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
  uploadDraftPhotos,
  type DraftPhoto,
} from "@/features/admin/product-photo-helpers"
import { NewProductPhotos } from "@/features/admin/product-photos-new"
import { StatusPanel } from "@/features/admin/product-status-panel"
import { errorMessage, post, put } from "@/lib/api"
import { notify } from "@/lib/notify"
import { invalidate } from "@/lib/resource"
import { navigate, onLinkClick, useLeaveGuard } from "@/lib/route"
import { cn } from "@/lib/utils"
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

// Save, Cancel and, for a saved product, History and Duplicate.
function FormActions({
  product,
  busy,
  dirty,
}: {
  product: AdminProduct | null
  busy: boolean
  dirty: boolean
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={busy}>
        {busy ? "Saving…" : product ? "Save changes" : "Add product"}
      </Button>
      {!product && (
        <Button
          type="submit"
          variant="outline"
          data-another="true"
          disabled={busy}
        >
          Add and start another
        </Button>
      )}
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
      {product && (
        <>
          <a
            href={`/admin/audit?entity=product&entityId=${product.id}`}
            onClick={onLinkClick}
            className={cn(buttonVariants({ variant: "ghost" }), "sm:ml-auto")}
          >
            <History aria-hidden="true" />
            History
          </a>
          <a
            href={`${LIST}/new?from=${product.id}`}
            onClick={onLinkClick}
            className={buttonVariants({ variant: "outline" })}
          >
            <Copy aria-hidden="true" />
            Duplicate
          </a>
        </>
      )}
    </div>
  )
}

export function ProductForm({
  product,
  start,
  categories,
}: {
  /** The product being edited; null for a new one. */
  product: AdminProduct | null
  /** What a new product's form starts with (empty, or a duplicate). */
  start: Values
  categories: AdminCategory[]
}) {
  // A saved product's form is remade for each revision (the page keys it),
  // so this only changes when "Add and start another" clears the form.
  const [initial, setInitial] = useState<Values>(() =>
    product ? fromProduct(product) : start
  )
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

  // After "Add and start another": an empty form in the same category, with
  // the cursor in Name, ready for the next product.
  function startAnother() {
    const fresh = emptyForm(categories)
    setInitial(fresh)
    setValues(fresh)
    setDrafts([])
    setSubmitted(false)
    // A duplicate's address (?from=) would refill the copy; drop it.
    navigate(`${LIST}/new`, { replace: true })
    // After the next paint: leaving a duplicate's address remakes the form,
    // and the new Name box only exists once React has rendered it.
    requestAnimationFrame(() => document.getElementById(FIELD_ID.name)?.focus())
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const another =
      (event.nativeEvent as SubmitEvent).submitter?.dataset.another === "true"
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
        rememberCategory(values.categoryId)
        const sent = await uploadDraftPhotos(
          made.id,
          values.name,
          drafts,
          (done) => setProgress(`Adding photo ${done + 1} of ${drafts.length}…`)
        )
        if (drafts.length > 0) {
          invalidate(API)
          invalidate(`${API}/${made.id}`)
          invalidate(`${API}/${made.id}/images`)
        }
        const open = {
          label: "Open it",
          onClick: () => navigate(`${LIST}/${made.id}`),
        }
        if (sent.problem) {
          // Stay with this product so the missing photos can be added.
          notify("Product added, but some photos did not upload", {
            type: "error",
            description: `${sent.done} of ${drafts.length} photos were added. ${sent.problem} Add the rest here.`,
          })
        } else if (another) {
          notify(`${made.name} added as a draft`, { action: open })
          startAnother()
          return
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
          categories={categories}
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
        <FormActions product={product} busy={busy} dirty={dirty} />
      </form>
    </div>
  )
}
