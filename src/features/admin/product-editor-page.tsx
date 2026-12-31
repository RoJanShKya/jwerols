import type { AdminCategoriesResponse, AdminProduct } from "@shared/api"

import { Page } from "@/components/page"
import { ErrorState, ListSkeleton } from "@/components/states"
import { ProductForm } from "@/features/admin/product-form"
import { duplicateOf, emptyForm } from "@/features/admin/product-form-helpers"
import { useResource } from "@/lib/resource"
import { useSearch } from "@/lib/route"

// /admin/products/new, /admin/products/new?from=:id (a duplicate) and
// /admin/products/:id.

const API = "/api/admin/products"
const ID = /^[A-Za-z0-9_-]{1,64}$/

function Loaded({
  product,
  source,
  categories,
}: {
  product: AdminProduct | null
  source: AdminProduct | null
  categories: AdminCategoriesResponse["categories"]
}) {
  // A new form for each saved revision, so it starts from what was saved.
  const key = product
    ? `${product.id}:${product.updatedAt}`
    : source
      ? `copy:${source.id}`
      : "new"
  return (
    <div className="space-y-4">
      {source && (
        <p role="status" className="text-sm text-muted-foreground">
          A copy of {source.name}. Give it its own SKU and add its photos;
          photos and stock aren&apos;t copied.
        </p>
      )}
      <ProductForm
        key={key}
        product={product}
        start={source ? duplicateOf(source) : emptyForm(categories)}
        categories={categories}
      />
    </div>
  )
}

function EditorBody({ id, from }: { id: string | null; from: string | null }) {
  const categories = useResource<AdminCategoriesResponse>(
    "/api/admin/categories"
  )
  const product = useResource<AdminProduct>(id ? `${API}/${id}` : null)
  const source = useResource<AdminProduct>(from ? `${API}/${from}` : null)
  // Only the reads this page asked for (a null path never loads).
  const reads = [
    categories,
    ...(id ? [product] : []),
    ...(from ? [source] : []),
  ]
  if (reads.some((read) => !read.data)) {
    const error = reads.find((read) => read.error)?.error
    return error ? (
      <ErrorState
        error={error}
        onRetry={() => reads.forEach((read) => read.reload())}
      />
    ) : (
      <ListSkeleton rows={6} />
    )
  }
  return (
    <Loaded
      product={product.data ?? null}
      source={source.data ?? null}
      categories={categories.data?.categories ?? []}
    />
  )
}

export function ProductEditorPage({ id }: { id: string | null }) {
  // Only a new product can be a copy; an id that isn't one is ignored.
  const raw = new URLSearchParams(useSearch()).get("from")
  const from = id === null && raw && ID.test(raw) ? raw : null
  // The name is the page title once loaded; the same read is shared.
  const name = useResource<AdminProduct>(id ? `${API}/${id}` : null).data?.name
  return (
    <Page
      title={
        id ? (name ?? "Product") : from ? "Duplicate product" : "New product"
      }
      width="narrow"
    >
      <EditorBody id={id} from={from} />
    </Page>
  )
}
