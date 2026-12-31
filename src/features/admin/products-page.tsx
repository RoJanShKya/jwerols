import { useEffect, useState } from "react"
import {
  ADMIN_PRODUCT_SORTS,
  BULK_MAX,
  PRODUCT_STATUSES,
  type AdminProductListResponse,
  type AdminProductRow,
  type AdminProductSort,
  type BulkStatusResponse,
  type AdminCategoriesResponse,
  type ProductStatus,
} from "@shared/api"
import {
  Copy,
  Download,
  ImageOff,
  Package,
  Pencil,
  Plus,
  Search,
  SearchX,
  Upload,
} from "lucide-react"

import { FormSelect } from "@/components/form-select"
import { ListCard, ListRow, Page } from "@/components/page"
import { EmptyState, ErrorState, ListSkeleton } from "@/components/states"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { buttonVariants } from "@/components/ui/button-variants"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { BulkEditDialog } from "@/features/admin/bulk-edit-dialog"
import { CatalogueHealth } from "@/features/admin/catalogue-health"
import { ImportDialog } from "@/features/admin/import-dialog"
import { QuickEditDialog } from "@/features/admin/quick-edit-dialog"
import { post } from "@/lib/api"
import { formatNpr } from "@/lib/catalogue"
import { notify, notifyError } from "@/lib/notify"
import { navigate, onLinkClick, useSearch } from "@/lib/route"
import { invalidate, useLatest, useResource } from "@/lib/resource"
import { cn } from "@/lib/utils"

// The product list (AD2-1): search, filters, sort and paging kept in the
// address (so a filtered view can be linked and Back works), select several
// rows and publish, unpublish or archive them together, with one Undo.

const PATH = "/admin/products"
const API = "/api/admin/products"

const SORT_LABELS: Record<AdminProductSort, string> = {
  updated: "Recently changed",
  newest: "Newest",
  name: "Name A to Z",
  "price-asc": "Price, low to high",
  "price-desc": "Price, high to low",
  "stock-asc": "Stock, low to high",
  "stock-desc": "Stock, high to low",
}
const STATUS_LABELS: Record<ProductStatus | "all", string> = {
  all: "All",
  active: "Active",
  draft: "Draft",
  archived: "Archived",
}
const STOCK_LABELS = { out: "Out of stock", low: "Low stock", in: "In stock" }
const MISSING_LABELS = { photo: "No photo", description: "No description" }

type Filters = {
  q: string
  status: ProductStatus | null
  category: string
  stock: keyof typeof STOCK_LABELS | ""
  missing: keyof typeof MISSING_LABELS | ""
  sort: AdminProductSort | ""
  page: number
}

function parse(search: string): Filters {
  const p = new URLSearchParams(search)
  const status = p.get("status")
  const stock = p.get("stock")
  const missing = p.get("missing")
  const sort = p.get("sort")
  const page = Number(p.get("page"))
  const q = (p.get("q") ?? "").slice(0, 80)
  return {
    q,
    status: PRODUCT_STATUSES.find((s) => s === status) ?? null,
    category: /^[a-z0-9-]{1,60}$/.test(p.get("category") ?? "")
      ? (p.get("category") ?? "")
      : "",
    stock: stock && stock in STOCK_LABELS ? (stock as Filters["stock"]) : "",
    missing:
      missing && missing in MISSING_LABELS
        ? (missing as Filters["missing"])
        : "",
    sort:
      ADMIN_PRODUCT_SORTS.find(
        (s) => s === sort && (s !== "updated" || q.length > 0)
      ) ?? "",
    page: Number.isInteger(page) && page > 1 ? page : 1,
  }
}

function toQuery(f: Filters) {
  const p = new URLSearchParams()
  if (f.q) p.set("q", f.q)
  if (f.status) p.set("status", f.status)
  if (f.category) p.set("category", f.category)
  if (f.stock) p.set("stock", f.stock)
  if (f.missing) p.set("missing", f.missing)
  if (f.sort) p.set("sort", f.sort)
  if (f.page > 1) p.set("page", String(f.page))
  return p.toString()
}

const BADGE: Record<ProductStatus, "default" | "secondary" | "outline"> = {
  active: "default",
  draft: "outline",
  archived: "secondary",
}

function stockLabel(stock: number) {
  return stock === 0 ? "Out of stock" : `${stock} in stock`
}

function Thumb({ product }: { product: AdminProductRow }) {
  return product.imageUrl ? (
    <img
      src={product.imageUrl}
      alt=""
      loading="lazy"
      className="size-10 shrink-0 rounded-md border bg-muted object-cover"
    />
  ) : (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-md border bg-muted text-muted-foreground">
      <ImageOff className="size-4" aria-hidden="true" />
      <span className="sr-only">No photo</span>
    </span>
  )
}

type Apply = (next: Partial<Filters>) => void

function FilterBar({
  filters,
  apply,
  text,
  onType,
  data,
  categories,
}: {
  filters: Filters
  apply: Apply
  text: string
  onType: (value: string) => void
  data: AdminProductListResponse | undefined
  categories: AdminCategoriesResponse | undefined
}) {
  return (
    <div className="mb-4 flex flex-col gap-3">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          aria-label="Search products by name, SKU or category"
          placeholder="Search by name, SKU or category"
          value={text}
          maxLength={80}
          onChange={(event) => onType(event.target.value)}
          className="pl-9"
        />
      </div>

      <div role="group" aria-label="Status" className="flex flex-wrap gap-1.5">
        {(["all", ...PRODUCT_STATUSES] as const).map((status) => {
          const on = (filters.status ?? "all") === status
          return (
            <Button
              key={status}
              size="sm"
              variant={on ? "secondary" : "ghost"}
              aria-pressed={on}
              onClick={() =>
                apply({ status: status === "all" ? null : status })
              }
            >
              {STATUS_LABELS[status]}
              {data && (
                <span className="font-normal text-muted-foreground tabular-nums">
                  {data.counts[status]}
                </span>
              )}
            </Button>
          )
        })}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <FormSelect
          aria-label="Category"
          value={filters.category}
          onChange={(e) => apply({ category: e.target.value })}
        >
          <option value="">All categories</option>
          {categories?.categories
            .filter((c) => c.parentId === null)
            .flatMap((parent) => [
              <option key={parent.id} value={parent.slug}>
                {parent.name}
              </option>,
              ...categories.categories
                .filter((c) => c.parentId === parent.id)
                .map((child) => (
                  <option key={child.id} value={child.slug}>
                    {"\u00a0\u00a0"}
                    {child.name}
                  </option>
                )),
            ])}
        </FormSelect>
        <FormSelect
          aria-label="Stock"
          value={filters.stock}
          onChange={(e) => apply({ stock: e.target.value as Filters["stock"] })}
        >
          <option value="">Any stock</option>
          {Object.entries(STOCK_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </FormSelect>
        <FormSelect
          aria-label="Missing"
          value={filters.missing}
          onChange={(e) =>
            apply({ missing: e.target.value as Filters["missing"] })
          }
        >
          <option value="">Any</option>
          {Object.entries(MISSING_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </FormSelect>
        <FormSelect
          aria-label="Sort by"
          value={filters.sort}
          onChange={(e) => apply({ sort: e.target.value as Filters["sort"] })}
        >
          <option value="">
            {filters.q ? "Best match" : SORT_LABELS.updated}
          </option>
          {ADMIN_PRODUCT_SORTS.filter((s) => filters.q || s !== "updated").map(
            (sort) => (
              <option key={sort} value={sort}>
                {SORT_LABELS[sort]}
              </option>
            )
          )}
        </FormSelect>
      </div>
    </div>
  )
}

// The line above the list: select all, and once rows are chosen the actions.
function SelectionBar({
  rows,
  total,
  filtered,
  selected,
  setSelected,
  working,
  onMove,
  onArchive,
  onEdit,
}: {
  rows: AdminProductRow[]
  total: number
  filtered: boolean
  selected: Set<string>
  setSelected: (ids: Set<string>) => void
  working: boolean
  onMove: (status: ProductStatus) => void
  onArchive: () => void
  onEdit: () => void
}) {
  const count = selected.size
  const allOnPage = rows.length > 0 && rows.every((p) => selected.has(p.id))
  const disabled = working || count > BULK_MAX
  return (
    <div
      className={cn(
        "mb-2 flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2 px-1 text-sm",
        count > 0 && "rounded-lg bg-muted px-3 py-1.5"
      )}
    >
      <label className="flex items-center gap-2.5 text-muted-foreground">
        <Checkbox
          checked={allOnPage}
          indeterminate={count > 0 && !allOnPage}
          onCheckedChange={(on) =>
            setSelected(on ? new Set(rows.map((p) => p.id)) : new Set())
          }
          aria-label="Select all products on this page"
        />
        {count > 0 ? (
          <span className="font-medium text-foreground">{count} selected</span>
        ) : (
          <span>
            {total} {total === 1 ? "product" : "products"}
            {filtered ? " found" : ""}
          </span>
        )}
      </label>
      {count > 0 && (
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={onEdit}
          >
            Edit prices and stock
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => onMove("active")}
          >
            Publish
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => onMove("draft")}
          >
            Unpublish
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={onArchive}
          >
            Archive
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setSelected(new Set())}
          >
            Clear
          </Button>
        </div>
      )}
    </div>
  )
}

function ProductRows({
  rows,
  selected,
  toggle,
  onEdit,
}: {
  rows: AdminProductRow[]
  selected: Set<string>
  toggle: (id: string, on: boolean) => void
  onEdit: (product: AdminProductRow) => void
}) {
  return (
    <ListCard label="Products">
      {rows.map((product) => (
        <ListRow
          key={product.id}
          href={`${PATH}/${product.id}`}
          title={product.name}
          leading={
            <span className="relative z-10 flex items-center gap-3">
              <Checkbox
                checked={selected.has(product.id)}
                onCheckedChange={(on) => toggle(product.id, Boolean(on))}
                aria-label={`Select ${product.name}`}
              />
              <Thumb product={product} />
            </span>
          }
          meta={[
            product.sku,
            product.categoryName,
            product.salePrice !== null
              ? `${formatNpr(product.salePrice)} (was ${formatNpr(product.price)})`
              : formatNpr(product.price),
            stockLabel(product.stock),
            product.imageCount === 0 ? "No photo" : null,
            product.hasDescription ? null : "No description",
          ]}
          trailing={
            <Badge variant={BADGE[product.status]}>
              {STATUS_LABELS[product.status]}
            </Badge>
          }
          actions={
            <>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Edit price and stock of ${product.name}`}
                onClick={() => onEdit(product)}
              >
                <Pencil aria-hidden="true" />
              </Button>
              <a
                href={`${PATH}/new?from=${product.id}`}
                onClick={onLinkClick}
                aria-label={`Duplicate ${product.name}`}
                title="Duplicate"
                className={buttonVariants({ variant: "ghost", size: "icon" })}
              >
                <Copy aria-hidden="true" />
              </a>
            </>
          }
        />
      ))}
    </ListCard>
  )
}

function Pager({
  page,
  pages,
  apply,
}: {
  page: number
  pages: number
  apply: Apply
}) {
  if (pages <= 1) return null
  return (
    <nav
      aria-label="Pages"
      className="mt-4 flex items-center justify-between gap-3 text-sm"
    >
      <Button
        variant="outline"
        size="sm"
        disabled={page <= 1}
        onClick={() => apply({ page: page - 1 })}
      >
        Previous
      </Button>
      <span className="text-muted-foreground tabular-nums">
        Page {page} of {pages}
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={page >= pages}
        onClick={() => apply({ page: page + 1 })}
      >
        Next
      </Button>
    </nav>
  )
}

// Publish, unpublish and archive, with the one Undo that puts every product
// back to the status it came from.
function useStatusChanges(onDone: () => void) {
  const [working, setWorking] = useState(false)

  async function putBack(
    changed: BulkStatusResponse["changed"],
    movedTo: ProductStatus
  ) {
    try {
      // The groups hold different products, so they can go back together.
      // Each group goes back only if it is still where this change put it.
      const results = await Promise.allSettled(
        PRODUCT_STATUSES.map((status) => {
          const ids = changed.filter((c) => c.from === status).map((c) => c.id)
          return ids.length
            ? post<BulkStatusResponse>(`${API}/status`, {
                ids,
                status,
                onlyFrom: movedTo,
              })
            : null
        })
      )
      invalidate(API)
      const failed = results.find((r) => r.status === "rejected")
      if (failed) throw failed.reason
      notify("Change undone")
    } catch (error) {
      notifyError("Couldn't undo that", error)
    }
  }

  async function move(ids: string[], status: ProductStatus) {
    setWorking(true)
    try {
      const { changed, blocked } = await post<BulkStatusResponse>(
        `${API}/status`,
        {
          ids,
          status,
        }
      )
      invalidate(API)
      onDone()
      if (blocked.length > 0) {
        notify(
          `${blocked.length} ${blocked.length === 1 ? "product" : "products"} not published`,
          {
            type: "error",
            description: `${blocked
              .map((b) => b.name)
              .slice(0, 3)
              .join(
                ", "
              )}${blocked.length > 3 ? " and more" : ""}: each needs a description and a photo.`,
          }
        )
        if (changed.length === 0) return
      }
      if (changed.length === 0) {
        notify("Nothing to change", {
          type: "info",
          description: `Those products are already ${STATUS_LABELS[status].toLowerCase()}.`,
        })
        return
      }
      const verb =
        status === "active"
          ? "published"
          : status === "draft"
            ? "moved to draft"
            : "archived"
      notify(
        `${changed.length} ${changed.length === 1 ? "product" : "products"} ${verb}`,
        {
          action: {
            label: "Undo",
            onClick: () => void putBack(changed, status),
          },
        }
      )
    } catch (error) {
      notifyError("Couldn't change those products", error)
    } finally {
      setWorking(false)
    }
  }
  return { move, working }
}

// What is typed in the search box, applied to the address 300 ms later.
function useTypedSearch() {
  const [typed, setTyped] = useState<string | null>(null)
  useEffect(() => {
    if (typed === null) return
    const id = window.setTimeout(() => {
      const next = toQuery({
        ...parse(window.location.search),
        q: typed.trim(),
        page: 1,
      })
      navigate(next ? `${PATH}?${next}` : PATH, { replace: true })
      setTyped(null)
    }, 300)
    return () => window.clearTimeout(id)
  }, [typed])
  return [typed, setTyped] as const
}

// The chosen rows. A new view (another filter or page) starts empty.
function useSelection(view: string) {
  const [picked, setPicked] = useState<{ view: string; ids: Set<string> }>({
    view,
    ids: new Set(),
  })
  const selected = picked.view === view ? picked.ids : new Set<string>()
  const setSelected = (ids: Set<string>) => setPicked({ view, ids })
  const toggle = (id: string, on: boolean) => {
    const next = new Set(selected)
    if (on) next.add(id)
    else next.delete(id)
    setSelected(next)
  }
  return { selected, setSelected, toggle }
}

function ProductResults({
  list,
  data,
  filters,
  apply,
  onClear,
}: {
  list: { error: unknown; reload: () => void }
  data: AdminProductListResponse | undefined
  filters: Filters
  apply: Apply
  onClear: () => void
}) {
  const { selected, setSelected, toggle } = useSelection(toQuery(filters))
  const [confirmArchive, setConfirmArchive] = useState(false)
  const [quick, setQuick] = useState<AdminProductRow | null>(null)
  const [bulk, setBulk] = useState<string[] | null>(null)
  const { move, working } = useStatusChanges(() => setSelected(new Set()))
  const chosen = [...selected]

  if (list.error && !data) {
    return <ErrorState error={list.error} onRetry={list.reload} />
  }
  if (!data) return <ListSkeleton rows={6} />
  if (data.counts.all === 0) {
    return (
      <EmptyState
        icon={Package}
        title="No products yet"
        description="Products you add will show up here, drafts included."
      />
    )
  }
  if (data.products.length === 0) {
    return (
      <EmptyState
        variant="inset"
        icon={SearchX}
        title="No products match"
        description="Try fewer filters or different words."
        action={
          <Button variant="outline" size="sm" onClick={onClear}>
            Clear filters
          </Button>
        }
      />
    )
  }
  return (
    <>
      <SelectionBar
        rows={data.products}
        total={data.total}
        filtered={Boolean(
          filters.q ||
          filters.status ||
          filters.category ||
          filters.stock ||
          filters.missing
        )}
        selected={selected}
        setSelected={setSelected}
        working={working}
        onMove={(status) => void move(chosen, status)}
        onArchive={() => setConfirmArchive(true)}
        onEdit={() => setBulk(chosen)}
      />
      <ProductRows
        rows={data.products}
        selected={selected}
        toggle={toggle}
        onEdit={setQuick}
      />
      <QuickEditDialog product={quick} onClose={() => setQuick(null)} />
      <BulkEditDialog
        ids={bulk}
        onClose={(saved) => {
          setBulk(null)
          if (saved) setSelected(new Set())
        }}
      />
      <Pager
        page={data.page}
        pages={Math.max(1, Math.ceil(data.total / data.pageSize))}
        apply={apply}
      />
      <AlertDialog open={confirmArchive} onOpenChange={setConfirmArchive}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Archive {chosen.length}{" "}
              {chosen.length === 1 ? "product" : "products"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Archived products leave the shop but keep their orders. You can
              undo this right after, or publish them again later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmArchive(false)
                void move(chosen, "archived")
              }}
            >
              Archive
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

export function ProductsPage() {
  const filters = parse(useSearch())
  const query = toQuery(filters)
  const apply: Apply = (next) => {
    // Any change but paging goes back to the first page.
    const text = toQuery({ ...filters, page: 1, ...next })
    navigate(text ? `${PATH}?${text}` : PATH, { replace: true })
  }
  const [typed, setTyped] = useTypedSearch()
  const list = useResource<AdminProductListResponse>(
    `${API}${query ? `?${query}` : ""}`
  )
  const data = useLatest(list.data)
  const categories = useResource<AdminCategoriesResponse>(
    "/api/admin/categories"
  ).data
  const [importing, setImporting] = useState(false)

  return (
    <Page
      title="Products"
      count={data?.counts.all}
      actions={
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setImporting(true)}
          >
            <Upload aria-hidden="true" />
            Import
          </Button>
          <a
            href={`${PATH}/new`}
            onClick={onLinkClick}
            className={buttonVariants({ size: "sm" })}
          >
            <Plus aria-hidden="true" />
            Add product
          </a>
          <a
            href={`${API}/export`}
            download
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Download aria-hidden="true" />
            Export
          </a>
        </>
      }
    >
      <ImportDialog open={importing} onClose={() => setImporting(false)} />
      {data && data.counts.all > 0 && (
        <CatalogueHealth onMissing={(missing) => apply({ missing })} />
      )}
      <FilterBar
        filters={filters}
        apply={apply}
        text={typed ?? filters.q}
        onType={setTyped}
        data={data}
        categories={categories}
      />
      <ProductResults
        list={list}
        data={data}
        filters={filters}
        apply={apply}
        onClear={() => {
          setTyped(null)
          navigate(PATH, { replace: true })
        }}
      />
    </Page>
  )
}
