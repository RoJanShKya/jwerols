import {
  LIMITS,
  MAX_STOCK,
  PRODUCT_LIMITS,
  type AdminCategory,
  type AdminProduct,
} from "@shared/api"

import { parseWhole } from "@/features/admin/product-edit-helpers"
import { STORAGE_PREFIX } from "@/lib/app"

// What the product editor's form holds, checks and sends.

export type Values = {
  name: string
  sku: string
  slug: string
  description: string
  categoryId: string
  price: string
  salePrice: string
  stock: string
  material: string
  color: string
  size: string
  isFeatured: boolean
  isBestseller: boolean
  seoTitle: string
  seoDescription: string
}
export type Errors = Partial<Record<keyof Values, string>>

export const EMPTY: Values = {
  name: "",
  sku: "",
  slug: "",
  description: "",
  categoryId: "",
  price: "",
  salePrice: "",
  stock: "0",
  material: "",
  color: "",
  size: "",
  isFeatured: false,
  isBestseller: false,
  seoTitle: "",
  seoDescription: "",
}

export function fromProduct(p: AdminProduct): Values {
  return {
    name: p.name,
    sku: p.sku,
    slug: p.slug,
    description: p.description,
    categoryId: p.categoryId,
    price: String(p.price),
    salePrice: p.salePrice === null ? "" : String(p.salePrice),
    stock: String(p.stock),
    material: p.material ?? "",
    color: p.color ?? "",
    size: p.size ?? "",
    isFeatured: p.isFeatured,
    isBestseller: p.isBestseller,
    seoTitle: p.seoTitle ?? "",
    seoDescription: p.seoDescription ?? "",
  }
}

/**
 * A new draft that starts from another product. What must be unique (SKU,
 * web address) or belongs to that product alone (stock, Bestseller, search
 * texts) starts empty. Photos are not copied.
 */
export function duplicateOf(p: AdminProduct): Values {
  return {
    ...fromProduct(p),
    sku: "",
    slug: "",
    stock: "0",
    isFeatured: false,
    isBestseller: false,
    seoTitle: "",
    seoDescription: "",
  }
}

// The category of the last product added in this browser, so the next new
// one starts there. Storage can be blocked; then nothing is remembered.
const LAST_CATEGORY = `${STORAGE_PREFIX}:admin-last-category`

export function rememberCategory(id: string) {
  try {
    localStorage.setItem(LAST_CATEGORY, id)
  } catch {
    // Not remembered; the next form starts with no category.
  }
}

/** An empty form, in the last used category if it still exists. */
export function emptyForm(categories: AdminCategory[]): Values {
  let last: string | null
  try {
    last = localStorage.getItem(LAST_CATEGORY)
  } catch {
    last = null
  }
  const known = categories.find((c) => c.id === last)
  return known ? { ...EMPTY, categoryId: known.id } : EMPTY
}

/** "Pearl drop earrings" becomes "pearl-drop-earrings". */
export function slugify(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, PRODUCT_LIMITS.slug)
    .replace(/-+$/g, "")
}

const SKU = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const WHOLE = "Enter a whole number of rupees."

function checkMoney(v: Values, errors: Errors) {
  const price = parseWhole(v.price)
  if (price === null || price < 1 || price > LIMITS.maxPrice) {
    errors.price = WHOLE
  }
  if (v.salePrice.trim() !== "") {
    const sale = parseWhole(v.salePrice)
    if (sale === null || sale < 1) errors.salePrice = WHOLE
    else if (price !== null && sale >= price) {
      errors.salePrice = "The discounted price must be lower than the price."
    }
  }
  const stock = parseWhole(v.stock)
  if (stock === null || stock > MAX_STOCK) {
    errors.stock = "Enter a whole number, 0 or more."
  }
}

function checkLengths(v: Values, errors: Errors) {
  const limits: [keyof Values, number][] = [
    ["material", PRODUCT_LIMITS.text],
    ["color", PRODUCT_LIMITS.text],
    ["size", PRODUCT_LIMITS.text],
    ["description", PRODUCT_LIMITS.description],
    ["seoTitle", PRODUCT_LIMITS.seoTitle],
    ["seoDescription", PRODUCT_LIMITS.seoDescription],
  ]
  for (const [key, max] of limits) {
    if (String(v[key]).length > max) {
      errors[key] = `Use up to ${max} characters.`
    }
  }
}

export function check(v: Values): Errors {
  const errors: Errors = {}
  if (v.name.trim() === "") errors.name = "Enter a name."
  else if (v.name.trim().length > PRODUCT_LIMITS.name) {
    errors.name = `Use up to ${PRODUCT_LIMITS.name} characters.`
  }
  if (v.sku.trim() === "") errors.sku = "Enter a SKU."
  else if (
    !SKU.test(v.sku.trim()) ||
    v.sku.trim().length > PRODUCT_LIMITS.sku
  ) {
    errors.sku = "Use up to 40 letters, numbers, dots, dashes or underscores."
  }
  if (v.categoryId === "") errors.categoryId = "Choose a category."
  if (v.slug !== "" && !SLUG.test(v.slug)) {
    errors.slug = "Use lower-case letters, numbers and single dashes."
  }
  checkMoney(v, errors)
  checkLengths(v, errors)
  return errors
}

const orNull = (text: string) => (text.trim() === "" ? null : text.trim())

/** The request body for the server; `slug` is empty for "make it for me". */
export function toBody(v: Values) {
  return {
    name: v.name.trim(),
    sku: v.sku.trim(),
    slug: v.slug,
    description: v.description.trim(),
    categoryId: v.categoryId,
    price: Number(v.price),
    salePrice: v.salePrice.trim() === "" ? null : Number(v.salePrice),
    stock: Number(v.stock),
    material: orNull(v.material),
    color: orNull(v.color),
    size: orNull(v.size),
    isFeatured: v.isFeatured,
    isBestseller: v.isBestseller,
    seoTitle: orNull(v.seoTitle),
    seoDescription: orNull(v.seoDescription),
  }
}

/** Categories as "Jewellery" and "Jewellery / Rings", in tree order. */
export function categoryOptions(categories: AdminCategory[]) {
  const roots = categories.filter((c) => c.parentId === null)
  return roots.flatMap((root) => [
    { id: root.id, label: root.name },
    ...categories
      .filter((c) => c.parentId === root.id)
      .map((c) => ({ id: c.id, label: `${root.name} / ${c.name}` })),
  ])
}

/** How the product would look in a search result. */
export function searchPreview(v: Values) {
  const address = v.slug || slugify(v.name) || "your-product"
  const description =
    v.seoDescription.trim() ||
    v.description.trim().replace(/\s+/g, " ").slice(0, 160)
  return {
    title: v.seoTitle.trim() || v.name.trim() || "Product name",
    address: `/product/${address}`,
    description: description || "Add a description to show a summary here.",
  }
}

export const sameValues = (a: Values, b: Values) =>
  (Object.keys(a) as (keyof Values)[]).every((k) => a[k] === b[k])
