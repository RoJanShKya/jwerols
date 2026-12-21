import { useEffect, useMemo } from "react"
import { Search, X } from "lucide-react"
import type {
  CategoriesResponse,
  CategoryItem,
  ProductListResponse,
} from "@shared/api"

import { EmptyState, NotFoundPage } from "@/components/states"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { FilterPanel } from "@/features/storefront/filter-panel"
import {
  ResultsBody,
  ResultsToolbar,
} from "@/features/storefront/product-results"
import { SearchForm } from "@/features/storefront/search-form"
import { isStatus, type ApiRequestError } from "@/lib/api"
import {
  NO_FILTERS,
  activeFilterCount,
  filtersToSearch,
  formatNpr,
  parseFilters,
  productsPath,
  shopPath,
  type ShopFilters,
} from "@/lib/catalogue"
import { useLatest, useResource } from "@/lib/resource"
import { rememberSearch } from "@/lib/search"
import { navigate, onLinkClick, useDocumentTitle, useSearch } from "@/lib/route"
import { cn } from "@/lib/utils"
// The catalogue: /shop (everything) and /shop/:category. Subcategory links,
// filters, sorting and numbered pages, all kept in the URL. Products come
// from /api/products; the page never decides a price or stock itself.
// The same page shows search results (/search?q=…): the words narrow the
// products, "Best match" becomes the default sort, and a search box on top
// changes the words.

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

// What /search shows before any words are typed.
function SearchPrompt({
  categories,
  title,
}: {
  categories: CategoryItem[] | undefined
  title: string
}) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10">
      <h1 className="text-2xl font-medium tracking-[-0.02em]">{title}</h1>
      <SearchForm initial="" />
      {categories && (
        <CategoryChips categories={categories} current={undefined} />
      )}
      <EmptyState
        icon={Search}
        title="What are you looking for?"
        description="Type a few words, like a material, a colour or a kind of jewellery."
      />
    </div>
  )
}

// The filters in the address. In the catalogue, search words there mean
// nothing, so they are ignored.
function useShopFilters(searching: boolean) {
  const search = useSearch()
  return useMemo(() => {
    if (searching) return parseFilters(search)
    const params = new URLSearchParams(search)
    params.delete("q")
    return parseFilters(params.toString())
  }, [search, searching])
}

function pageTitle(
  searching: boolean,
  q: string | null,
  current: CategoryItem | undefined
) {
  if (!searching) return current?.name ?? "Shop"
  return q ? `Results for “${q}”` : "Search"
}

// Each section (and search) starts from a clean slate: the list kept on screen
// while a new one loads must never be another section's products.
export function ShopPage({
  slug,
  searching = false,
}: {
  slug: string | null
  searching?: boolean
}) {
  return (
    <ShopContent
      key={`${searching ? "search" : "shop"}:${slug ?? ""}`}
      slug={slug}
      searching={searching}
    />
  )
}

function ShopContent({
  slug,
  searching,
}: {
  slug: string | null
  searching: boolean
}) {
  const filters = useShopFilters(searching)
  const q = filters.q
  const categories = useResource<CategoriesResponse>("/api/categories")
  const products = useResource<ProductListResponse>(
    searching && !q ? null : productsPath(slug, filters)
  )
  const data = useLatest(products.data)

  // A search is worth remembering once it has found something (not a typo).
  const found = products.data?.total ?? 0
  useEffect(() => {
    if (searching && q && found > 0) rememberSearch(q)
  }, [searching, q, found])

  const list = categories.data?.categories
  const current = slug ? list?.find((c) => c.slug === slug) : undefined
  const unknownCategory =
    isStatus(products.error, 404) ||
    (slug !== null && list !== undefined && !current)
  const title = pageTitle(searching, q, current)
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
  if (searching && !q) return <SearchPrompt categories={list} title={title} />

  return (
    <ShopView
      slug={slug}
      searching={searching}
      filters={filters}
      title={title}
      categories={list}
      current={current}
      data={data}
      products={products}
    />
  )
}

// The page itself: heading, filters, toolbar and list.
function ShopView({
  slug,
  searching,
  filters,
  title,
  categories,
  current,
  data,
  products,
}: {
  slug: string | null
  searching: boolean
  filters: ShopFilters
  title: string
  categories: CategoryItem[] | undefined
  current: CategoryItem | undefined
  data: ProductListResponse | undefined
  products: {
    error: ApiRequestError | undefined
    reloading: boolean
    reload: () => void
  }
}) {
  const q = filters.q
  // Filters replace the URL (no new Back step, no jump to the top); a new
  // page is a new step.
  function update(change: Partial<ShopFilters>) {
    const next = { ...filters, ...change, page: change.page ?? 1 }
    navigate((searching ? "/search" : shopPath(slug)) + filtersToSearch(next), {
      replace: change.page === undefined,
    })
  }

  const activeCount = activeFilterCount(filters)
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
      {searching ? (
        <SearchForm initial={q ?? ""} />
      ) : (
        categories && (
          <CategoryChips categories={categories} current={current} />
        )
      )}

      <div className="mt-6 grid gap-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <aside aria-label="Filters" className="hidden lg:block">
          {panel}
        </aside>

        <div className="min-w-0">
          <ResultsToolbar
            panel={panel}
            data={data}
            noun={searching ? "result" : "product"}
            activeCount={activeCount}
            sort={filters.sort}
            hasQuery={q !== null}
            onSort={(sort) => update({ sort })}
          />
          {activeCount > 0 && (
            <div className="mt-4">
              <ActiveFilters filters={filters} onChange={update} />
            </div>
          )}
          <div className="mt-6" aria-busy={products.reloading}>
            <ResultsBody
              data={data}
              error={products.error}
              reloading={products.reloading}
              onReload={products.reload}
              activeCount={activeCount}
              searching={searching}
              q={q}
              inCategory={slug !== null}
              onUpdate={update}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
