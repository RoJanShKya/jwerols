import { PackageOpen, SearchX, SlidersHorizontal } from "lucide-react"
import {
  PRODUCT_SORTS,
  type ProductListResponse,
  type ProductSort,
} from "@shared/api"

import { Delayed, EmptyState, ErrorState } from "@/components/states"
import { Button } from "@/components/ui/button"
import { buttonVariants } from "@/components/ui/button-variants"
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
import { ProductCard } from "@/features/storefront/product-card"
import type { ApiRequestError } from "@/lib/api"
import { NO_FILTERS, SORT_LABELS, type ShopFilters } from "@/lib/catalogue"
import { onLinkClick } from "@/lib/route"
import { cn } from "@/lib/utils"

// The pieces of the product list the shop and search pages share: the loading
// skeleton, page numbers, the toolbar (Filters button, count, sort) and the
// list itself with each of its empty and error states.

type Update = (change: Partial<ShopFilters>) => void

// "1 product", "12 products".
const plural = (count: number, noun: string) =>
  `${count} ${count === 1 ? noun : `${noun}s`}`
export function ProductGridSkeleton() {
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

export function Pagination({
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
        aria-disabled={page <= 1}
        className="aria-disabled:opacity-50 max-md:h-11"
        onClick={() => page > 1 && onPage(page - 1)}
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
        aria-disabled={page >= pages}
        className="aria-disabled:opacity-50 max-md:h-11"
        onClick={() => page < pages && onPage(page + 1)}
      >
        Next
      </Button>
    </nav>
  )
}

export function ResultsToolbar({
  panel,
  data,
  noun,
  activeCount,
  sort,
  hasQuery,
  onSort,
}: {
  panel: React.ReactNode
  data: ProductListResponse | undefined
  noun: "product" | "result"
  activeCount: number
  sort: ProductSort
  hasQuery: boolean
  onSort: (sort: ProductSort) => void
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <Sheet>
          <SheetTrigger
            render={
              <Button variant="outline" className="h-11 md:h-10 lg:hidden">
                <SlidersHorizontal aria-hidden="true" />
                Filters{activeCount > 0 ? ` (${activeCount})` : ""}
              </Button>
            }
          />
          <SheetContent side="left" className="w-[min(22rem,90vw)] gap-0">
            <SheetHeader>
              <SheetTitle>Filters</SheetTitle>
              <SheetDescription className="sr-only">
                Narrow the products by price, material, colour and availability.
              </SheetDescription>
            </SheetHeader>
            <div className="overflow-y-auto px-4 pb-4">{panel}</div>
            <div className="mt-auto border-t p-4">
              <SheetClose render={<Button className="h-11 w-full" />}>
                {data ? `Show ${plural(data.total, noun)}` : `Show ${noun}s`}
              </SheetClose>
            </div>
          </SheetContent>
        </Sheet>
        <p
          role="status"
          className="text-meta text-muted-foreground tabular-nums"
        >
          {data ? plural(data.total, noun) : ""}
        </p>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Sort by</span>
        <NativeSelect
          value={sort}
          onChange={(event) => onSort(event.target.value as ProductSort)}
        >
          {PRODUCT_SORTS.filter((s) => hasQuery || s !== "relevance").map(
            (s) => (
              <NativeSelectOption key={s} value={s}>
                {SORT_LABELS[s]}
              </NativeSelectOption>
            )
          )}
        </NativeSelect>
      </label>
    </div>
  )
}

function LinkButton({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      onClick={onLinkClick}
      className={buttonVariants({ variant: "outline", size: "sm" })}
    >
      {children}
    </a>
  )
}

// A list with nothing in it: say why, and offer the way out.
function NoProducts({
  activeCount,
  searching,
  q,
  inCategory,
  onUpdate,
}: {
  activeCount: number
  searching: boolean
  q: string | null
  inCategory: boolean
  onUpdate: Update
}) {
  if (activeCount > 0)
    return (
      <EmptyState
        icon={SearchX}
        title="No products match these filters"
        description="Try removing a filter."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => onUpdate({ ...NO_FILTERS })}
          >
            Clear all filters
          </Button>
        }
      />
    )
  if (searching)
    return (
      <EmptyState
        icon={SearchX}
        title={`No results for “${q}”`}
        description="Check the spelling, or try fewer or different words."
        action={<LinkButton href="/shop">Browse the whole shop</LinkButton>}
      />
    )
  return (
    <EmptyState
      icon={PackageOpen}
      title="No products here yet"
      description="We're adding products. Please check back soon."
      action={
        inCategory ? (
          <LinkButton href="/shop">See the whole shop</LinkButton>
        ) : undefined
      }
    />
  )
}

// The list, or what stands in for it: an error, the skeleton, or an empty state.
export function ResultsBody({
  data,
  error,
  reloading,
  onReload,
  activeCount,
  searching,
  q,
  inCategory,
  onUpdate,
}: {
  data: ProductListResponse | undefined
  error: ApiRequestError | undefined
  reloading: boolean
  onReload: () => void
  activeCount: number
  searching: boolean
  q: string | null
  inCategory: boolean
  onUpdate: Update
}) {
  if (error && !data)
    return (
      <ErrorState
        title="Couldn't load the products"
        error={error}
        onRetry={onReload}
      />
    )
  if (!data) return <ProductGridSkeleton />
  if (data.total === 0)
    return (
      <NoProducts
        activeCount={activeCount}
        searching={searching}
        q={q}
        inCategory={inCategory}
        onUpdate={onUpdate}
      />
    )
  if (data.products.length === 0)
    // A page number past the end (an old link, or filters that shrank the list).
    return (
      <EmptyState
        icon={SearchX}
        title="That page doesn't exist"
        description="There are fewer pages than that."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => onUpdate({ page: 1 })}
          >
            Go to page 1
          </Button>
        }
      />
    )
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize))
  return (
    <>
      {error && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          Couldn't refresh the list, so this may be out of date.{" "}
          <button type="button" className="underline" onClick={onReload}>
            Try again
          </button>
        </p>
      )}
      <ul
        className={cn(
          "grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 xl:grid-cols-4",
          reloading && "opacity-70 transition-opacity"
        )}
      >
        {data.products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </ul>
      <Pagination
        page={data.page}
        pages={pages}
        onPage={(page) => onUpdate({ page })}
      />
    </>
  )
}
