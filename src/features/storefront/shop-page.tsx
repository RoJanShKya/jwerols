import { useMemo } from "react"
import { PackageOpen, SearchX, SlidersHorizontal, X } from "lucide-react"
import {
  PRODUCT_SORTS,
  type CategoriesResponse,
  type CategoryItem,
  type ProductListResponse,
  type ProductSort,
} from "@shared/api"

import {
  Delayed,
  EmptyState,
  ErrorState,
  NotFoundPage,
} from "@/components/states"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { FilterPanel } from "@/features/storefront/filter-panel"
import { ProductCard } from "@/features/storefront/product-card"
import { isStatus } from "@/lib/api"
import {
  NO_FILTERS,
  SORT_LABELS,
  activeFilterCount,
  filtersToSearch,
  formatNpr,
  parseFilters,
  productsPath,
  shopPath,
  type ShopFilters,
} from "@/lib/catalogue"
import { useLatest, useResource } from "@/lib/resource"
import { navigate, onLinkClick, useDocumentTitle, useSearch } from "@/lib/route"
import { cn } from "@/lib/utils"

// The catalogue: /shop (everything) and /shop/:category. Subcategory links,
// filters, sorting and numbered pages, all kept in the URL. Products come
// from /api/products; the page never decides a price or stock itself.

function CategoryChips({
  categories,
  current,
}: {
  categories: CategoryItem[]
  current: CategoryItem | undefined
}) {
  // Top level at /shop; otherwise the siblings (or children) of where we are.
  const parent = current?.parentId
    ? categories.find((c) => c.id === current.parentId)
    : current
  const items = categories.filter((c) =>
    parent ? c.parentId === parent.id : c.parentId === null
  )
  if (items.length === 0) return null
  const links = [
    {
      key: "all",
      label: parent ? `All ${parent.name}` : "All",
      href: shopPath(parent?.slug ?? null),
      active: parent ? current?.id === parent.id : !current,
    },
    ...items.map((c) => ({
      key: c.id,
      label: c.name,
      href: shopPath(c.slug),
      active: current?.id === c.id,
    })),
  ]
  return (
    <nav aria-label="Categories" className="mt-4">
      <ul className="flex flex-wrap gap-2">
        {links.map(({ key, label, href, active }) => (
          <li key={key}>
            <a
              href={href}
              onClick={onLinkClick}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-10 items-center rounded-lg border px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring md:h-9",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-hover hover:text-foreground"
              )}
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

function ProductGridSkeleton() {
  return (
    <Delayed>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <li key={index}>
            <Skeleton className="aspect-[4/5] w-full rounded-xl" />
            <Skeleton className="mt-3 h-3.5 w-2/3" />
            <Skeleton className="mt-2 h-3 w-1/3" />
          </li>
        ))}
      </ul>
    </Delayed>
  )
}

// Page numbers: first, last, and two either side of the current one.
function pageList(page: number, pages: number) {
  const shown = new Set([
    1,
    pages,
    page - 2,
    page - 1,
    page,
    page + 1,
    page + 2,
  ])
  const numbers = [...shown]
    .filter((n) => n >= 1 && n <= pages)
    .sort((a, b) => a - b)
  const out: (number | "gap")[] = []
  numbers.forEach((n, index) => {
    if (index > 0 && n - numbers[index - 1] > 1) out.push("gap")
    out.push(n)
  })
  return out
}

function Pagination({
  page,
  pages,
  onPage,
}: {
  page: number
  pages: number
  onPage: (page: number) => void
}) {
  if (pages <= 1) return null
  return (
    <nav
      aria-label="Pagination"
      className="mt-10 flex flex-wrap items-center justify-center gap-2"
    >
      <Button
        variant="outline"
        size="sm"
        className="max-md:h-11"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        Previous
      </Button>
      {pageList(page, pages).map((entry, index) =>
        entry === "gap" ? (
          <span
            key={`gap-${index}`}
            aria-hidden="true"
            className="px-1 text-muted-foreground"
          >
            …
          </span>
        ) : (
          <Button
            key={entry}
            variant={entry === page ? "default" : "outline"}
            size="sm"
            className="min-w-9 tabular-nums max-md:h-10 max-md:min-w-10"
            aria-label={`Page ${entry}`}
            aria-current={entry === page ? "page" : undefined}
            onClick={() => entry !== page && onPage(entry)}
          >
            {entry}
          </Button>
        )
      )}
      <Button
        variant="outline"
        size="sm"
        className="max-md:h-11"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
      >
        Next
      </Button>
    </nav>
  )
}

function ActiveFilters({
  filters,
  onChange,
}: {
  filters: ShopFilters
  onChange: (change: Partial<ShopFilters>) => void
}) {
  const chips: { key: string; label: string; clear: Partial<ShopFilters> }[] =
    []
  if (filters.minPrice !== null || filters.maxPrice !== null) {
    const { minPrice, maxPrice } = filters
    const label =
      minPrice !== null && maxPrice !== null
        ? `${formatNpr(minPrice)} to ${formatNpr(maxPrice)}`
        : minPrice !== null
          ? `From ${formatNpr(minPrice)}`
          : `Up to ${formatNpr(maxPrice ?? 0)}`
    chips.push({
      key: "price",
      label,
      clear: { minPrice: null, maxPrice: null },
    })
  }
  if (filters.material)
    chips.push({
      key: "material",
      label: filters.material,
      clear: { material: null },
    })
  if (filters.color)
    chips.push({ key: "color", label: filters.color, clear: { color: null } })
  if (filters.inStock)
    chips.push({ key: "stock", label: "In stock", clear: { inStock: false } })
  if (chips.length === 0) return null
  return (
    <ul
      aria-label="Active filters"
      className="flex flex-wrap items-center gap-2"
    >
      {chips.map(({ key, label, clear }) => (
        <li key={key}>
          <Button
            variant="outline"
            size="sm"
            className="max-md:h-10"
            onClick={() => onChange(clear)}
          >
            <span className="sr-only">Remove filter: </span>
            {label}
            <X aria-hidden="true" />
          </Button>
        </li>
      ))}
      <li>
        <Button
          variant="ghost"
          size="sm"
          className="max-md:h-10"
          onClick={() => onChange({ ...NO_FILTERS })}
        >
          Clear all
        </Button>
      </li>
    </ul>
  )
}

export function ShopPage({ slug }: { slug: string | null }) {
  const search = useSearch()
  const filters = useMemo(() => parseFilters(search), [search])
  const categories = useResource<CategoriesResponse>("/api/categories")
  const products = useResource<ProductListResponse>(productsPath(slug, filters))
  const data = useLatest(products.data)

  const list = categories.data?.categories ?? []
  const current = slug ? list.find((c) => c.slug === slug) : undefined
  const unknownCategory =
    isStatus(products.error, 404) ||
    (slug !== null && categories.data !== undefined && !current)
  const title = current?.name ?? "Shop"
  useDocumentTitle(unknownCategory ? "Page not found" : title)

  if (unknownCategory) {
    return (
      <NotFoundPage
        title="Category not found"
        description="That category doesn't exist."
        back={{ label: "See the whole shop", href: "/shop" }}
      />
    )
  }

  // Filters replace the URL (no new Back step, no jump to the top); a new
  // page is a new step.
  function update(change: Partial<ShopFilters>) {
    const next = { ...filters, ...change, page: change.page ?? 1 }
    navigate(shopPath(slug) + filtersToSearch(next), {
      replace: change.page === undefined,
    })
  }

  const activeCount = activeFilterCount(filters)
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  const panel = data ? (
    <FilterPanel facets={data.facets} filters={filters} onChange={update} />
  ) : (
    // The sidebar and the Filters sheet keep their shape while loading.
    <div className="flex flex-col gap-6" aria-hidden="true">
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-8 w-2/3" />
    </div>
  )

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10">
      <h1 className="text-2xl font-medium tracking-[-0.02em]">{title}</h1>
      {categories.data && <CategoryChips categories={list} current={current} />}

      <div className="mt-6 grid gap-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <aside aria-label="Filters" className="hidden lg:block">
          {panel}
        </aside>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Sheet>
                <SheetTrigger
                  render={
                    <Button variant="outline" className="h-10 lg:hidden">
                      <SlidersHorizontal aria-hidden="true" />
                      Filters{activeCount > 0 ? ` (${activeCount})` : ""}
                    </Button>
                  }
                />
                <SheetContent side="left" className="w-[min(22rem,90vw)] gap-0">
                  <SheetHeader>
                    <SheetTitle>Filters</SheetTitle>
                    <SheetDescription className="sr-only">
                      Narrow the products by price, material, colour and
                      availability.
                    </SheetDescription>
                  </SheetHeader>
                  <div className="overflow-y-auto px-4 pb-4">{panel}</div>
                  <div className="mt-auto border-t p-4">
                    <SheetClose render={<Button className="h-11 w-full" />}>
                      {data ? `Show ${data.total} products` : "Show products"}
                    </SheetClose>
                  </div>
                </SheetContent>
              </Sheet>
              <p
                role="status"
                className="text-meta text-muted-foreground tabular-nums"
              >
                {data
                  ? `${data.total} ${data.total === 1 ? "product" : "products"}`
                  : ""}
              </p>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">Sort by</span>
              <NativeSelect
                value={filters.sort}
                onChange={(event) =>
                  update({ sort: event.target.value as ProductSort })
                }
              >
                {PRODUCT_SORTS.map((sort) => (
                  <NativeSelectOption key={sort} value={sort}>
                    {SORT_LABELS[sort]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
          </div>

          {activeCount > 0 && (
            <div className="mt-4">
              <ActiveFilters filters={filters} onChange={update} />
            </div>
          )}

          <div className="mt-6" aria-busy={products.reloading}>
            {products.error && !data ? (
              <ErrorState
                title="Couldn't load the products"
                error={products.error}
                onRetry={products.reload}
              />
            ) : !data ? (
              <ProductGridSkeleton />
            ) : data.total === 0 ? (
              activeCount > 0 ? (
                <EmptyState
                  icon={SearchX}
                  title="No products match these filters"
                  description="Try removing a filter."
                  action={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => update({ ...NO_FILTERS })}
                    >
                      Clear all filters
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={PackageOpen}
                  title="No products here yet"
                  description="We're adding products. Please check back soon."
                  action={
                    slug ? (
                      <Button
                        variant="outline"
                        size="sm"
                        nativeButton={false}
                        render={<a href="/shop" onClick={onLinkClick} />}
                      >
                        See the whole shop
                      </Button>
                    ) : undefined
                  }
                />
              )
            ) : data.products.length === 0 ? (
              // A page number past the end (an old link, or filters that
              // shrank the list).
              <EmptyState
                icon={SearchX}
                title="That page doesn't exist"
                description="There are fewer pages than that."
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => update({ page: 1 })}
                  >
                    Go to page 1
                  </Button>
                }
              />
            ) : (
              <>
                {products.error && (
                  <p role="alert" className="mb-4 text-sm text-destructive">
                    Couldn't refresh the list, so this may be out of date.{" "}
                    <button
                      type="button"
                      className="underline"
                      onClick={products.reload}
                    >
                      Try again
                    </button>
                  </p>
                )}
                <ul
                  className={cn(
                    "grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 xl:grid-cols-4",
                    products.reloading && "opacity-70 transition-opacity"
                  )}
                >
                  {data.products.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </ul>
                <Pagination
                  page={data.page}
                  pages={pages}
                  onPage={(page) => update({ page })}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
