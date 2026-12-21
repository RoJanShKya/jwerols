// The contract between the React app (src/) and the Worker API (worker/).
// Both sides import these types; change them deliberately and on both sides.

// Every error response: { error: "What happened and what to do" }.
export type ApiError = { error: string }

// Limits used by the API (zod) and by the app's controls.
export const LIMITS = {
  pageSize: 48,
  defaultPageSize: 20,
  maxPage: 1000,
  maxPrice: 10_000_000,
  filterText: 40,
  // Search: the longest text we read, and how many words of it count.
  searchText: 80,
  // D1 allows 100 bound values per query and each word uses 8 + 7 of them, so
  // six words with every filter on is 98. Raising this needs a new look.
  searchTerms: 6,
  // Suggestions shown while typing.
  suggestions: 6,
} as const

// Prices are whole Nepalese rupees (NPR).
export type ProductSort =
  "relevance" | "newest" | "popular" | "price-asc" | "price-desc" | "discount"

export const PRODUCT_SORTS: readonly ProductSort[] = [
  "relevance",
  "newest",
  "popular",
  "price-asc",
  "price-desc",
  "discount",
]

// GET /api/categories
export type CategoryItem = {
  id: string
  slug: string
  name: string
  parentId: string | null
  // Active products in this category (a parent counts its children's too).
  productCount: number
}
export type CategoriesResponse = { categories: CategoryItem[] }

// A product as shown on a card in a list.
export type ProductCard = {
  id: string
  slug: string
  name: string
  price: number
  // Lower than price when the product is on sale, otherwise null.
  salePrice: number | null
  imageUrl: string | null
  imageAlt: string
  inStock: boolean
  categorySlug: string
}

// GET /api/products?q=&category=&sort=&minPrice=&maxPrice=&material=&color=
//   &inStock=1&collection=bestseller|featured&page=&pageSize=
// With q, only products matching every word are listed, best match first
// (sort=relevance, the default for a search; it means "newest" without q).
export type ProductListResponse = {
  products: ProductCard[]
  total: number
  page: number
  pageSize: number
  // Values the filters can offer, from the active products in the same
  // category (not from the current filters).
  facets: {
    materials: string[]
    colors: string[]
    minPrice: number | null
    maxPrice: number | null
  }
}

// GET /api/search/suggest?q=: a few quick matches while someone types.
export type SuggestResponse = {
  // The words the server searched for (cleaned up from what was typed).
  terms: string[]
  products: ProductCard[]
  // Categories whose name matches, to jump straight to a section.
  categories: { slug: string; name: string }[]
  // All matching products, not just the ones listed here.
  total: number
}

// The shop's rules that decide what a product page says (the owner's
// decisions, docs/design/storefront-brief.md): the warranty covers items over
// this price, and these categories can't be returned.
export const POLICY = {
  warrantyOverNpr: 500,
  returnDays: 7,
  nonReturnableCategories: ["earrings"],
} as const

// GET /api/products/:slug
export type ProductDetail = {
  id: string
  slug: string
  sku: string
  name: string
  // Plain text as the owner wrote it; paragraphs are separated by blank lines.
  description: string
  price: number
  salePrice: number | null
  // Only filled in when the owner provided it; the page never guesses.
  material: string | null
  color: string | null
  inStock: boolean
  // Set only when 1 to 3 are really left, for "Only 2 left".
  lowStock: number | null
  category: {
    slug: string
    name: string
    parent: { slug: string; name: string } | null
  }
  images: { id: string; url: string; alt: string }[]
  // Up to four other active products from the same category.
  related: ProductCard[]
}
// GET /api/health
export type HealthResponse = {
  ok: true
  // "production", "development" or "test" (wrangler.jsonc / .dev.vars).
  environment: string
  // ISO time on the server, so the app can show the API answered just now.
  time: string
}

// Customer accounts (email and password).
export const AUTH_LIMITS = {
  nameMax: 60,
  emailMax: 254,
  passwordMin: 8,
  passwordMax: 128,
} as const

export type AuthUser = { id: string; name: string; email: string }

// GET /api/auth/me: `user` is null when nobody is signed in (not an error).
export type MeResponse = { user: AuthUser | null }

// POST /api/auth/signup and /api/auth/login answer with the signed-in person.
export type AuthResponse = {
  user: AuthUser
  /** True when this login also connected a waiting Google account. */
  googleLinked?: boolean
}

/** Which sign-in methods are switched on (GET /api/auth/providers). */
export type ProvidersResponse = { google: boolean }

/** Why Google sign-in sent the person back to /login (?google=<code>). */
export const GOOGLE_ERRORS = [
  "denied", // they cancelled on Google's page
  "expired", // the attempt timed out, was used already, or isn't theirs
  "failed", // Google didn't give a valid answer
  "unverified", // their Google email isn't verified
  "link", // that email has a password account: log in to connect Google
  "busy", // too many attempts from this address
  "unavailable", // Google sign-in isn't set up
] as const
export type GoogleError = (typeof GOOGLE_ERRORS)[number]

// The signed-in person's account page (GET and PATCH /api/account/profile).
export type AccountProfile = {
  id: string
  name: string
  email: string
  // ISO time the account was created.
  createdAt: string
  // True when a Google account is connected to this one.
  googleLinked: boolean
}

// The most products one person can keep in their wishlist.
export const WISHLIST_LIMIT = 100

// GET /api/account/wishlist: the saved products, newest first. Products that
// are no longer on sale (draft or archived) are left out.
export type WishlistResponse = { products: ProductCard[] }
