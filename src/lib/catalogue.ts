import { LIMITS, PRODUCT_SORTS, type ProductSort } from "@shared/api"

// The shop's filters live in the URL (/shop/earrings?sort=price-asc&page=2),
// so a filtered view can be shared, reloaded and used with Back. These
// helpers turn the query string into a typed state and back, and into the
// API request.

export type ShopFilters = {
  // What was searched for (the /search page), or null in the catalogue.
  q: string | null
  sort: ProductSort
  minPrice: number | null
  maxPrice: number | null
  material: string | null
  color: string | null
  inStock: boolean
  page: number
}

// Best match first for a search, newest first otherwise.
export function defaultSort(q: string | null): ProductSort {
  return q ? "relevance" : "newest"
}

export const SORT_LABELS: Record<ProductSort, string> = {
  relevance: "Best match",
  newest: "Newest",
  popular: "Popular",
  "price-asc": "Price: low to high",
  "price-desc": "Price: high to low",
  discount: "Biggest discount",
}

function whole(value: string | null, max: number): number | null {
  if (value === null || !/^\d+$/.test(value)) return null
  const n = Number(value)
  return n <= max ? n : null
}

function label(value: string | null): string | null {
  const text = value?.trim()
  return text ? text.slice(0, LIMITS.filterText) : null
}

// Words typed in the search box: spaces tidied, cut at the length the API reads.
export function cleanQuery(value: string | null): string | null {
  const text = value
    ?.replace(/\s+/g, " ")
    .trim()
    .slice(0, LIMITS.searchText)
    .trim()
  return text ? text : null
}

export function parseFilters(search: string): ShopFilters {
  const params = new URLSearchParams(search)
  const q = cleanQuery(params.get("q"))
  const sort = params.get("sort") as ProductSort | null
  const page = whole(params.get("page"), LIMITS.maxPage)
  let minPrice = whole(params.get("minPrice"), LIMITS.maxPrice)
  let maxPrice = whole(params.get("maxPrice"), LIMITS.maxPrice)
  // A hand-edited URL with the range the wrong way round still works.
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice)
    [minPrice, maxPrice] = [maxPrice, minPrice]
  return {
    q,
    // "Best match" only means something when there is a search.
    sort:
      sort && PRODUCT_SORTS.includes(sort) && (q || sort !== "relevance")
        ? sort
        : defaultSort(q),
    minPrice,
    maxPrice,
    material: label(params.get("material")),
    color: label(params.get("color")),
    inStock: params.get("inStock") === "1",
    page: page && page >= 1 ? page : 1,
  }
}

// Only what differs from the defaults, so URLs stay short.
export function filtersToSearch(filters: ShopFilters): string {
  const params = new URLSearchParams()
  if (filters.q) params.set("q", filters.q)
  if (filters.sort !== defaultSort(filters.q)) params.set("sort", filters.sort)
  if (filters.minPrice !== null)
    params.set("minPrice", String(filters.minPrice))
  if (filters.maxPrice !== null)
    params.set("maxPrice", String(filters.maxPrice))
  if (filters.material) params.set("material", filters.material)
  if (filters.color) params.set("color", filters.color)
  if (filters.inStock) params.set("inStock", "1")
  if (filters.page > 1) params.set("page", String(filters.page))
  const text = params.toString()
  return text ? `?${text}` : ""
}

export function productsPath(slug: string | null, filters: ShopFilters) {
  const params = new URLSearchParams(filtersToSearch(filters))
  if (slug) params.set("category", slug)
  const text = params.toString()
  return `/api/products${text ? `?${text}` : ""}`
}

export function shopPath(slug: string | null) {
  return slug ? `/shop/${slug}` : "/shop"
}

export function searchPath(q: string) {
  return `/search?${new URLSearchParams({ q })}`
}

// How many filters (not sort or page) are switched on.
export function activeFilterCount(filters: ShopFilters) {
  return (
    Number(filters.minPrice !== null || filters.maxPrice !== null) +
    Number(filters.material !== null) +
    Number(filters.color !== null) +
    Number(filters.inStock)
  )
}

export const NO_FILTERS = {
  minPrice: null,
  maxPrice: null,
  material: null,
  color: null,
  inStock: false,
  page: 1,
} as const

// "NPR 1,250" with Nepal's digit grouping.
export function formatNpr(amount: number) {
  return `NPR ${amount.toLocaleString("en-IN")}`
}
