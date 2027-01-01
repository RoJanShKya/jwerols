// Audit rows in plain words, for the activity page and its CSV export. Both
// sides import this, so the page and the file always say the same thing.
// An action this file doesn't know yet still reads sensibly: its own name
// and a generic line per changed field.

const ACTIONS: Record<string, string> = {
  "product.create": "Added a product",
  "product.update": "Edited a product",
  "product.edit": "Changed price or stock",
  "product.restore": "Undid a price or stock change",
  "product.import": "Imported a product",
  "product.publish": "Published a product",
  "product.unpublish": "Moved a product to draft",
  "product.archive": "Archived a product",
  "product.image_add": "Added a photo",
  "product.image_alt": "Changed a photo description",
  "product.image_order": "Reordered photos",
  "product.image_remove": "Removed a photo",
  "category.create": "Added a category",
  "category.update": "Edited a category",
  "category.reorder": "Reordered categories",
  "category.delete": "Deleted a category",
  "admin.invite": "Invited an admin",
  "admin.password.reset": "Reset an admin's temporary password",
  "admin.deactivate": "Turned off an admin",
  "admin.reactivate": "Turned an admin back on",
  "user.role.set": "Changed a role",
  "user.password.change": "Changed their password",
  "audit.export": "Exported the activity log",
}

/** The sentence for an action: "Changed price or stock". */
export function actionLabel(action: string): string {
  return ACTIONS[action] ?? action
}

/** Every action the describer knows, for the Action filter. */
export const KNOWN_ACTIONS = Object.keys(ACTIONS)

const FIELDS: Record<string, string> = {
  name: "Name",
  sku: "SKU",
  slug: "Web address",
  description: "Description",
  categoryId: "Category",
  parentId: "Parent category",
  price: "Price",
  salePrice: "Discounted price",
  stock: "Stock",
  reason: "Reason",
  material: "Material",
  color: "Colour",
  size: "Size",
  isFeatured: "Featured",
  isBestseller: "Bestseller",
  seoTitle: "Search title",
  seoDescription: "Search description",
  status: "Status",
  alt: "Photo description",
  order: "Order",
  role: "Role",
  hidden: "Hidden",
  email: "Email",
  rows: "Rows",
}
// Internal ids: kept in the raw view, left out of the sentence.
const QUIET = new Set(["imageId", "id", "filters"])
const MONEY = new Set(["price", "salePrice"])
const STATUS: Record<string, string> = {
  active: "published",
  draft: "draft",
  archived: "archived",
}

function fieldLabel(key: string) {
  return (
    FIELDS[key] ??
    key
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/_/g, " ")
      .replace(/^./, (c) => c.toUpperCase())
  )
}

function show(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "none"
  if (typeof value === "boolean") return value ? "yes" : "no"
  if (typeof value === "number") {
    return MONEY.has(key)
      ? `NPR ${value.toLocaleString("en-IN")}`
      : value.toLocaleString("en-IN")
  }
  if (typeof value === "string") {
    if (key === "status") return STATUS[value] ?? value
    const flat = value.replace(/\s+/g, " ").trim()
    return flat.length > 60 ? `“${flat.slice(0, 57)}…”` : `“${flat}”`
  }
  if (Array.isArray(value)) return `${value.length} items`
  return "changed"
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

/**
 * One line per changed field: "Price: NPR 5,000 → NPR 4,500", "Stock: 3"
 * (set for the first time) or "Photo description: “Ring” → none".
 * A new order reads "Order changed"; long texts are shortened.
 */
export function describeChanges(before: unknown, after: unknown): string[] {
  const b = asRecord(before)
  const a = asRecord(after)
  if (b.truncated || a.truncated) return ["Too large to show in full"]
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter(
    (key) => !QUIET.has(key)
  )
  return keys.map((key) => {
    const label = fieldLabel(key)
    if (key === "order") return "Order changed"
    // worker/audit.ts replaces secret fields with "[hidden]" before saving.
    if (b[key] === "[hidden]" || a[key] === "[hidden]") {
      return `${label}: hidden`
    }
    if (!(key in b)) return `${label}: ${show(key, a[key])}`
    if (!(key in a)) return `${label}: ${show(key, b[key])} (removed)`
    return `${label}: ${show(key, b[key])} → ${show(key, a[key])}`
  })
}

/** The whole row as one line, for the CSV: "Changed price or stock. Price: …" */
export function describeAudit(entry: {
  action: string
  before: unknown
  after: unknown
}): string {
  const changes = describeChanges(entry.before, entry.after)
  return [actionLabel(entry.action), ...changes].join(". ")
}
