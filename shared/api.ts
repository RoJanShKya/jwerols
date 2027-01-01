// The contract between the React app (src/) and the Worker API (worker/).
// Both sides import these types; change them deliberately and on both sides.

// Every error response: { error: "What happened and what to do" }. `code` is
// there only when the app should react in a particular way.
// - "reauth_required": ask for the person's password, then try again.
export type ApiErrorCode = "reauth_required"
export type ApiError = { error: string; code?: ApiErrorCode }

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
  size: string | null
  inStock: boolean
  // Set only when 1 to 3 are really left, for "Only 2 left".
  lowStock: number | null
  category: {
    slug: string
    name: string
    // True when the category (or its parent) is hidden from the shop: the
    // page then has no link to it and no "more in" row.
    hidden: boolean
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

// Who a person is on the site. The server reads it from the database on every
// request; the app only uses it to hide what a role can't use.
export const ROLES = ["customer", "admin"] as const
export type Role = (typeof ROLES)[number]

export type AuthUser = {
  id: string
  name: string
  email: string
  role: Role
  // True while the password is a temporary one an admin handed over: the app
  // sends the person to "choose a new password" and nothing else works yet.
  mustChangePassword: boolean
}

// GET /api/auth/me: `user` is null when nobody is signed in (not an error).
export type MeResponse = { user: AuthUser | null }

// POST /api/auth/signup and /api/auth/login answer with the signed-in person.
export type AuthResponse = {
  user: AuthUser
  /** True when this login also connected a waiting Google account. */
  googleLinked?: boolean
}

// Temporary passwords (invites and resets) work for this long.
export const TEMP_PASSWORD_HOURS = 72

// POST /api/auth/password: change your own password. Other sign-ins of the
// same account end; this one stays.
export type ChangePasswordRequest = {
  currentPassword: string
  newPassword: string
}

// An account as the admin list shows it (the list holds admins; a role change
// can answer with the same shape for someone who is now a customer).
export type AdminAccount = {
  id: string
  name: string
  email: string
  role: Role
  createdAt: string
  // Set when the account is turned off.
  disabledAt: string | null
  // True until the person has chosen their own password (an invite or reset
  // that hasn't been used yet, or has run out).
  passwordPending: boolean
  // When the temporary password stops working; null once it is changed.
  passwordExpiresAt: string | null
}
// GET /api/admin/admins
export type AdminListResponse = { admins: AdminAccount[] }

// POST /api/admin/admins { name, email }: creates a new admin account with a
// temporary password. An email that already has an account is refused (see
// worker/routes/admin-users.ts for why).
// POST /api/admin/users/:id/temporary-password answers the same way.
// The password is shown once, here; the server keeps only its hash.
export type TemporaryPasswordResponse = {
  admin: AdminAccount
  temporaryPassword: string
}

// PATCH /api/admin/users/:id/role { role }, POST .../deactivate and
// .../reactivate answer with the account after the change.
export type AdminAccountResponse = { admin: AdminAccount }

// Admin sessions end this long after sign-in, and are not extended by use.
export const ADMIN_SESSION_HOURS = 12
// A risky admin action needs the password typed again within this long.
export const REAUTH_MINUTES = 10

// POST /api/admin/reauth: type your password again to unlock risky actions
// for REAUTH_MINUTES. `until` is when they lock again.
export type ReauthRequest = { password: string }
export type ReauthResponse = { until: string }

// GET /api/admin/me: the signed-in admin (401 signed out, 403 for a customer).
export type AdminMeResponse = { user: AuthUser }

/** Which sign-in methods are switched on (GET /api/auth/providers). */
export type ProvidersResponse = { google: boolean }

// GET /api/config: what the page may show. `demoMode` turns on the one-click
// demo sign-ins (local and the demo Worker only).
export type ConfigResponse = { demoMode: boolean }
// POST /api/auth/demo { role }: signs in as that role's demo account.
export type DemoSignInRequest = { role: Role }

/** Why Google sign-in sent the person back to /login (?google=<code>). */
export const GOOGLE_ERRORS = [
  "denied", // they cancelled on Google's page
  "expired", // the attempt timed out, was used already, or isn't theirs
  "failed", // Google didn't give a valid answer
  "unverified", // their Google email isn't verified
  "link", // that email has a password account: log in to connect Google
  "busy", // too many attempts from this address
  "unavailable", // Google sign-in isn't set up
  "disabled", // this account has been turned off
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

// ---- Admin catalogue (AD2) ----

export const PRODUCT_STATUSES = ["draft", "active", "archived"] as const
export type ProductStatus = (typeof PRODUCT_STATUSES)[number]

// A product with this many or fewer left counts as "low" in the admin list.
// (It becomes a setting with the rest of the shop's settings, AD6.)
export const LOW_STOCK = 3

export const ADMIN_PRODUCT_SORTS = [
  "updated",
  "newest",
  "name",
  "price-asc",
  "price-desc",
  "stock-asc",
  "stock-desc",
] as const
export type AdminProductSort = (typeof ADMIN_PRODUCT_SORTS)[number]

// GET /api/admin/products?q=&status=&category=&stock=out|low|in
//   &missing=photo|description&sort=&page=&pageSize=
// Every status is listed (the shop only shows "active"). With q, best match
// first unless sort is given.
export type AdminProductRow = {
  id: string
  slug: string
  sku: string
  name: string
  status: ProductStatus
  price: number
  salePrice: number | null
  stock: number
  categoryId: string
  categoryName: string
  imageUrl: string | null
  imageCount: number
  hasDescription: boolean
  updatedAt: string
}
export type AdminProductListResponse = {
  products: AdminProductRow[]
  total: number
  page: number
  pageSize: number
  // Across the whole catalogue (ignoring the filters), for the status tabs.
  counts: Record<ProductStatus | "all", number>
}

// GET /api/admin/products/health: what in the catalogue needs fixing.
// `noPhoto` and `noDescription` count every status, so they match the list's
// `missing` filter. `duplicateNames` leaves archived products out (an old
// archived version may share a name on purpose) and lists at most
// HEALTH_MAX_GROUPS groups; `duplicateGroups` is the full count.
export const HEALTH_MAX_GROUPS = 20

export type CatalogueHealthResponse = {
  noPhoto: number
  noDescription: number
  duplicateGroups: number
  duplicateNames: {
    name: string
    products: { id: string; name: string; sku: string; status: ProductStatus }[]
  }[]
}

// POST /api/admin/products/status { ids, status }: publish, unpublish or
// archive up to BULK_MAX products at once. `changed` lists what really
// moved and from where, so one Undo can put each back. Products that were
// already in that status are left out.
export const BULK_MAX = 50
export type BulkStatusRequest = {
  ids: string[]
  status: ProductStatus
  // Only move products currently in this status (used by Undo).
  onlyFrom?: ProductStatus
}
export type BulkStatusResponse = {
  changed: { id: string; from: ProductStatus }[]
  // Products that were not published because something is missing (a
  // description), with the reason.
  blocked: { id: string; name: string; reason: string }[]
}

// ---- Admin categories (AD2-5) ----

export const CATEGORY_NAME_MAX = 60

// GET /api/admin/categories: every category, hidden ones too, in menu order
// (roots first by sort order, each followed by its children). The tree is two
// levels deep: a category is a root or sits under a root.
export type AdminCategory = {
  id: string
  // The web address (/shop/:slug). Fixed once created, so links keep working.
  slug: string
  name: string
  parentId: string | null
  hidden: boolean
  // Products directly in this category, any status.
  productCount: number
  childCount: number
}
export type AdminCategoriesResponse = { categories: AdminCategory[] }

// POST /api/admin/categories { name, slug?, parentId } answers 201 with the
// new category. PATCH /api/admin/categories/:id { name?, parentId?, hidden? }
// and PUT /api/admin/categories/order answer with the whole list again.
export type CreateCategoryRequest = {
  name: string
  slug?: string
  parentId: string | null
}
export type UpdateCategoryRequest = {
  name?: string
  parentId?: string | null
  hidden?: boolean
}
// The new order of one group of siblings (parentId null = the roots). It must
// list exactly the categories that are in that group now.
export type ReorderCategoriesRequest = {
  parentId: string | null
  ids: string[]
}

// ---- Admin price and stock edits (AD2-4) ----

export const STOCK_REASONS = [
  "received",
  "sold",
  "damaged",
  "returned",
  "correction",
] as const
export type StockReason = (typeof STOCK_REASONS)[number]
export const MAX_STOCK = 1_000_000

// How a bulk edit changes one number. Prices are whole NPR.
export type PriceOp =
  | { mode: "set"; value: number }
  | { mode: "add"; value: number } // negative takes away
  | { mode: "percent"; value: number } // +10 raises by 10%, -10 lowers
export type SalePriceOp =
  | { mode: "set"; value: number }
  | { mode: "percentOff"; value: number } // of the (new) price
  | { mode: "clear" }
export type StockOp =
  { mode: "set"; value: number } | { mode: "add"; value: number }

// POST /api/admin/products/bulk-edit/preview and /bulk-edit: the same body.
// At least one of price, salePrice, stock. `reason` applies to the stock
// change (default "correction").
export type BulkEditRequest = {
  ids: string[]
  price?: PriceOp
  salePrice?: SalePriceOp
  stock?: StockOp
  reason?: StockReason
}

export type Money = {
  price: number
  salePrice: number | null
  stock: number
}
export type BulkEditItem = {
  id: string
  name: string
  sku: string
  before: Money
  after: Money
  // Why this product can't be changed; empty when it can.
  problems: string[]
}
// The preview changes nothing. `changing` products would change, `blocked`
// have a problem, `unchanged` already have those values.
export type BulkEditPreview = {
  items: BulkEditItem[]
  changing: number
  blocked: number
  unchanged: number
}

// What was saved. `updatedAt` is the product's new revision: Undo only works
// while the product is still at it.
export type AppliedEdit = {
  id: string
  name: string
  before: Money
  after: Money
  updatedAt: string
}
export type BulkEditApplied = {
  applied: AppliedEdit[]
  skipped: { id: string; name: string; reason: string }[]
  unchanged: number
}

// PATCH /api/admin/products/:id: one product from the list. Only the fields
// sent change (salePrice null removes the sale). `updatedAt` is the revision
// the page read: if someone changed the product since, the answer is 409.
export type QuickEditRequest = {
  price?: number
  salePrice?: number | null
  stock?: number
  reason?: StockReason
  updatedAt: string
}

// POST /api/admin/products/restore: Undo. Each item goes back to `to` if the
// product is still at `updatedAt`; otherwise it is skipped.
export type RestoreRequest = {
  items: ({ id: string; updatedAt: string } & Money)[]
}
export type RestoreResponse = { restored: number; skipped: number }

// ---- CSV import and export (AD2-7) ----

// GET /api/admin/products/export: every product as a CSV file, in the same
// columns the import reads. The import columns, in this order:
export const IMPORT_COLUMNS = [
  "sku",
  "name",
  "category",
  "price",
  "sale_price",
  "stock",
  "material",
  "color",
  "description",
] as const
export const IMPORT_MAX_ROWS = 200
export const IMPORT_MAX_CHARS = 1_000_000

// POST /api/admin/products/import/preview and /import: the same body, the
// file's text. The preview saves nothing and lists every problem. The import
// saves only when the preview has none, and answers 409 otherwise.
export type ImportRequest = { csv: string }
export type ImportRowAction = "create" | "update" | "same"
export type ImportRow = {
  /** The line in the file (the header is line 1). */
  line: number
  sku: string
  name: string
  action: ImportRowAction
  /** What would change, in words; empty when nothing would. */
  summary: string
  problems: string[]
}
export type ImportPreview = {
  rows: ImportRow[]
  creating: number
  updating: number
  unchanged: number
  blocked: number
  /** Problems with the file as a whole (columns, size); no rows are read. */
  fileProblems: string[]
}
export type ImportApplied = {
  created: number
  updated: number
  // Existing products that someone else changed while the import ran.
  skipped: number
}

// ---- Product editor (AD2-2) ----

export const PRODUCT_LIMITS = {
  name: 120,
  sku: 40,
  slug: 80,
  description: 5000,
  text: 60, // material, colour, size
  seoTitle: 70,
  seoDescription: 160,
} as const

// GET /api/admin/products/:id
export type AdminProduct = {
  id: string
  slug: string
  sku: string
  name: string
  description: string
  categoryId: string
  price: number
  salePrice: number | null
  stock: number
  material: string | null
  color: string | null
  size: string | null
  isFeatured: boolean
  isBestseller: boolean
  status: ProductStatus
  seoTitle: string | null
  seoDescription: string | null
  imageCount: number
  updatedAt: string
}

// What the editor saves. Empty optional text is sent as null.
export type ProductInput = {
  name: string
  sku: string
  slug: string
  description: string
  categoryId: string
  price: number
  salePrice: number | null
  material: string | null
  color: string | null
  size: string | null
  isFeatured: boolean
  isBestseller: boolean
  seoTitle: string | null
  seoDescription: string | null
}
// POST /api/admin/products: a new DRAFT. `slug` may be empty (made from the
// name). Stock starts here; later changes go through `stock` on PUT.
export type CreateProductRequest = Omit<ProductInput, "slug"> & {
  slug?: string
  stock: number
}
// PUT /api/admin/products/:id: the whole form. `updatedAt` is the revision the
// page read; 409 if someone changed the product since. A changed `stock` is
// recorded with `reason`.
export type UpdateProductRequest = ProductInput & {
  stock: number
  reason?: StockReason
  updatedAt: string
}

// ---- Product photos (AD2-3) ----

export const IMAGE_LIMITS = {
  maxBytes: 5 * 1024 * 1024,
  maxPerProduct: 10,
  altMax: 140,
} as const
// What an upload may be. The type is checked against the file's first bytes.
export const IMAGE_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
}

// The first photo is the cover. `url` is where the page can show it now
// (drafts too).
export type AdminImage = { id: string; url: string; alt: string }
export type AdminImagesResponse = { images: AdminImage[] }
// POST /api/admin/products/:id/images: multipart form data, fields `file` and
// `alt`; answers 201 with the whole list. PATCH .../images/:imageId { alt };
// PUT .../images/order { ids } (the first is the cover); DELETE .../images/:imageId.
export type ImageAltRequest = { alt: string }
export type ImageOrderRequest = { ids: string[] }

// GET /api/admin/audit: the activity log, newest first (AD6-4). Filters:
// `who` (a user id, "system" or "admins"), `entity` (product, category,
// user), `entityId`, `action`, and `from`/`to` (ISO times, inclusive from,
// exclusive to). `entityName` is the record's name today (null once it's
// gone). `people` lists everyone who appears in the log, for the Who filter.
export const AUDIT_PAGE_SIZE = 50
// POST /api/admin/audit/export sends at most this many rows.
export const AUDIT_EXPORT_MAX = 2000
export const AUDIT_ENTITIES = ["product", "category", "user"] as const
export type AuditEntity = (typeof AUDIT_ENTITIES)[number]

export type AuditPerson = {
  id: string
  name: string
  email: string
  role: Role
}

export type AuditRow = {
  id: string
  at: string
  /** Null for the app's own jobs (the "system" actor) or a deleted account. */
  actor: AuditPerson | null
  actorId: string
  action: string
  entity: string
  entityId: string
  entityName: string | null
  before: unknown
  after: unknown
}

export type AuditFilters = {
  who?: string
  entity?: AuditEntity
  entityId?: string
  action?: string
  from?: string
  to?: string
}

export type AuditListResponse = {
  entries: AuditRow[]
  total: number
  page: number
  pageSize: number
  people: AuditPerson[]
}

// POST /api/admin/audit/export { ...AuditFilters }: needs a recent password
// check. The export is itself written to the log.
export type AuditExportResponse = {
  filename: string
  csv: string
  rows: number
  /** True when more rows matched than AUDIT_EXPORT_MAX. */
  capped: boolean
}
