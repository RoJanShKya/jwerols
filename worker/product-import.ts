import {
  IMPORT_COLUMNS,
  IMPORT_MAX_ROWS,
  LIMITS,
  MAX_STOCK,
  type ImportRow,
  type Money,
} from "../shared/api"
import { parseCsv, readCell } from "./csv"
import { compute, sameMoney } from "./product-edits"
import { slugFor } from "./routes/admin-categories"

// Reads a product CSV and works out, row by row, what an import would do.
// A row whose SKU is new creates a DRAFT product (an import never publishes).
// A row whose SKU exists changes only its price, sale price and stock; its
// other cells are not read, so an import can't rename or recategorise.

const IGNORED = ["status"] // an export's extra column: accepted, not used
const SKU = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/
const WHOLE = /^\d{1,9}$/

export type Existing = Money & {
  id: string
  sku: string
  name: string
  updatedAt: string
}
export type Lookups = {
  /** Existing products by upper-cased SKU. */
  bySku: Map<string, Existing>
  /** Category ids by lower-cased id or name. */
  categories: Map<string, string>
  /** Slugs already used by products. */
  slugs: Set<string>
}

export type NewProduct = {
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
}
export type PlannedRow = ImportRow & {
  create?: NewProduct
  update?: { existing: Existing; after: Money }
}
export type Plan = {
  rows: PlannedRow[]
  fileProblems: string[]
  skus: string[]
}

type Cells = Record<string, string>

function whole(text: string, min: number, max: number, label: string) {
  if (!WHOLE.test(text)) return `${label} must be a whole number.`
  const n = Number(text)
  return n < min || n > max ? `${label} must be ${min} to ${max}.` : null
}

/** The file as header and rows, or the problems that stop us reading it. */
export function readFile(csv: string) {
  const parsed = parseCsv(csv)
  if ("error" in parsed) return { fileProblems: [parsed.error] }
  const [head, ...body] = parsed.rows
  if (!head) return { fileProblems: ["The file is empty."] }
  const header = head.map((h) => h.trim().toLowerCase())
  const known = new Set<string>([...IMPORT_COLUMNS, ...IGNORED])
  const problems: string[] = []
  if (!header.includes("sku")) problems.push('The file needs a "sku" column.')
  for (const h of header) {
    if (!known.has(h)) problems.push(`Unknown column "${h}".`)
  }
  if (new Set(header).size !== header.length) {
    problems.push("A column name is used twice.")
  }
  if (body.length === 0) problems.push("The file has no products.")
  if (body.length > IMPORT_MAX_ROWS) {
    problems.push(`Import up to ${IMPORT_MAX_ROWS} products at a time.`)
  }
  if (problems.length > 0) return { fileProblems: problems }
  return {
    header,
    lines: body.map((cells, i) => ({
      line: i + 2,
      cells: Object.fromEntries(
        header.map((h, k) => [h, readCell(cells[k] ?? "")])
      ) as Cells,
      extra: cells.length > header.length,
    })),
  }
}

function describe(before: Money, after: Money) {
  const show = (v: number | null) => (v === null ? "none" : `NPR ${v}`)
  const parts: string[] = []
  if (before.price !== after.price) {
    parts.push(`price ${show(before.price)} to ${show(after.price)}`)
  }
  if (before.salePrice !== after.salePrice) {
    parts.push(`sale ${show(before.salePrice)} to ${show(after.salePrice)}`)
  }
  if (before.stock !== after.stock) {
    parts.push(`stock ${before.stock} to ${after.stock}`)
  }
  return parts.join(", ")
}

function planUpdate(
  header: string[],
  cells: Cells,
  existing: Existing,
  problems: string[]
) {
  const before: Money = {
    price: existing.price,
    salePrice: existing.salePrice,
    stock: existing.stock,
  }
  const ops: Parameters<typeof compute>[1] = {}
  // A blank cell leaves price and stock alone; a blank sale price ends the sale.
  if (header.includes("price") && cells.price) {
    const bad = whole(cells.price, 1, LIMITS.maxPrice, "Price")
    if (bad) problems.push(bad)
    else ops.price = { mode: "set", value: Number(cells.price) }
  }
  if (header.includes("sale_price")) {
    if (cells.sale_price === "") ops.salePrice = { mode: "clear" }
    else {
      const bad = whole(
        cells.sale_price ?? "",
        1,
        LIMITS.maxPrice,
        "Discounted price"
      )
      if (bad) problems.push(bad)
      else ops.salePrice = { mode: "set", value: Number(cells.sale_price) }
    }
  }
  if (header.includes("stock") && cells.stock) {
    const bad = whole(cells.stock, 0, MAX_STOCK, "Stock")
    if (bad) problems.push(bad)
    else ops.stock = { mode: "set", value: Number(cells.stock) }
  }
  if (problems.length > 0) return { after: before, same: false }
  const { after, problems: rule } = compute(before, ops)
  problems.push(...rule)
  return { after, same: rule.length === 0 && sameMoney(before, after) }
}

function planCreate(
  cells: Cells,
  look: Lookups,
  taken: Set<string>,
  problems: string[]
): NewProduct | undefined {
  const name = cells.name ?? ""
  if (name === "" || name.length > 120) {
    problems.push("A new product needs a name of up to 120 characters.")
  }
  const categoryId = look.categories.get((cells.category ?? "").toLowerCase())
  if (!categoryId) {
    problems.push(
      cells.category
        ? `There is no category "${cells.category}".`
        : "A new product needs a category."
    )
  }
  const priceBad = whole(cells.price ?? "", 1, LIMITS.maxPrice, "Price")
  if (priceBad) problems.push(priceBad)
  const sale = cells.sale_price ?? ""
  const saleBad =
    sale === "" ? null : whole(sale, 1, LIMITS.maxPrice, "Discounted price")
  if (saleBad) problems.push(saleBad)
  else if (sale !== "" && !priceBad && Number(sale) >= Number(cells.price)) {
    problems.push("The discounted price must be lower than the price.")
  }
  const stockBad =
    (cells.stock ?? "") === ""
      ? null
      : whole(cells.stock!, 0, MAX_STOCK, "Stock")
  if (stockBad) problems.push(stockBad)
  for (const [key, max] of [
    ["material", 60],
    ["color", 60],
    ["description", 5000],
  ] as const) {
    if ((cells[key] ?? "").length > max) {
      problems.push(`The ${key} is longer than ${max} characters.`)
    }
  }
  if (problems.length > 0 || !categoryId) return undefined

  // The address comes from the name; on a clash the SKU is added.
  const base = slugFor(name) || slugFor(cells.sku ?? "")
  let slug = base
  if (look.slugs.has(slug) || taken.has(slug)) {
    slug = `${base}-${slugFor(cells.sku ?? "")}`.slice(0, 80)
  }
  if (!slug || look.slugs.has(slug) || taken.has(slug)) {
    problems.push("Couldn't make a web address for this name.")
    return undefined
  }
  taken.add(slug)
  return {
    id: crypto.randomUUID(),
    slug,
    sku: cells.sku ?? "",
    name,
    description: cells.description ?? "",
    categoryId,
    price: Number(cells.price),
    salePrice: sale === "" ? null : Number(sale),
    stock: (cells.stock ?? "") === "" ? 0 : Number(cells.stock),
    material: cells.material || null,
    color: cells.color || null,
  }
}

/** Every SKU the file mentions, so the caller can load those products. */
export function skusIn(csv: string): string[] {
  const file = readFile(csv)
  if (!file.lines) return []
  return [
    ...new Set(
      file.lines.map((l) => (l.cells.sku ?? "").toUpperCase()).filter(Boolean)
    ),
  ]
}

/** What an import of this file would do. Pure: all reading is in `look`. */
export function planImport(csv: string, look: Lookups): Plan {
  const file = readFile(csv)
  if (!file.lines || !file.header) {
    return { rows: [], fileProblems: file.fileProblems ?? [], skus: [] }
  }
  const seen = new Set<string>()
  const taken = new Set<string>()
  const rows = file.lines.map(({ line, cells, extra }): PlannedRow => {
    const problems: string[] = []
    const sku = cells.sku ?? ""
    const key = sku.toUpperCase()
    if (extra) problems.push("This row has more cells than the header.")
    if (!SKU.test(sku)) {
      problems.push(
        "The SKU is 1 to 40 letters, numbers, dots, dashes or underscores."
      )
    } else if (seen.has(key)) {
      problems.push(`The SKU ${sku} is already used on an earlier row.`)
    }
    seen.add(key)
    const base = { line, sku, name: cells.name ?? "", problems }
    const existing = look.bySku.get(key)
    if (problems.length > 0) {
      return { ...base, action: "same", summary: "" }
    }
    if (existing) {
      const { after, same } = planUpdate(file.header, cells, existing, problems)
      return {
        ...base,
        name: existing.name,
        action: same ? "same" : "update",
        summary: same || problems.length ? "" : describe(existing, after),
        update: same || problems.length ? undefined : { existing, after },
      }
    }
    const create = planCreate(cells, look, taken, problems)
    return {
      ...base,
      action: "create",
      summary: create
        ? `NPR ${create.price}, stock ${create.stock}`
        : "",
      create,
    }
  })
  return { rows, fileProblems: [], skus: [...seen] }
}
