import type { AdminCategoriesResponse, AdminProduct } from "@shared/api"

import { Page } from "@/components/page"
import { ErrorState, ListSkeleton } from "@/components/states"
import { ProductForm } from "@/features/admin/product-form"
import { useResource } from "@/lib/resource"

// /admin/products/new and /admin/products/:id.

const API = "/api/admin/products"

function Loaded({
  product,
  categories,
}: {
  product: AdminProduct | null
  categories: AdminCategoriesResponse["categories"]
}) {
  // A new form for each saved revision, so it starts from what was saved.
  return (
    <ProductForm
      key={product ? `${product.id}:${product.updatedAt}` : "new"}
      product={product}
      categories={categories}
    />
  )
}

function EditorBody({ id }: { id: string | null }) {
  const categories = useResource<AdminCategoriesResponse>(
    "/api/admin/categories"
  )
  const product = useResource<AdminProduct>(id ? `${API}/${id}` : null)
  const error = (id ? product.error : null) ?? categories.error
  if (!categories.data || (id !== null && !product.data)) {
    return error ? (
      <ErrorState
        error={error}
        onRetry={() => {
          product.reload()
          categories.reload()
        }}
      />
    ) : (
      <ListSkeleton rows={6} />
    )
  }
  return (
    <Loaded
      product={id ? (product.data ?? null) : null}
      categories={categories.data.categories}
    />
  )
}

export function ProductEditorPage({ id }: { id: string | null }) {
  // The name is the page title once loaded; the same read is shared.
  const name = useResource<AdminProduct>(id ? `${API}/${id}` : null).data?.name
  return (
    <Page title={id ? (name ?? "Product") : "New product"} width="narrow">
      <EditorBody id={id} />
    </Page>
  )
}
