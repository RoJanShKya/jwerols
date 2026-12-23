import {
  LIMITS,
  MAX_STOCK,
  type Money,
  type PriceOp,
  type SalePriceOp,
  type StockOp,
} from "../shared/api"

// The arithmetic of a price and stock edit, kept free of the database so every
// rule can be tested on its own. A product that would break a rule is not
// changed: `problems` says why, in words a shop owner can act on.

export type Ops = {
  price?: PriceOp
  salePrice?: SalePriceOp
  stock?: StockOp
}

export type Computed = { after: Money; problems: string[] }

const whole = (n: number) => (Number.isFinite(n) ? Math.round(n) : NaN)

function newPrice(price: number, op: PriceOp) {
  if (op.mode === "set") return op.value
  if (op.mode === "add") return price + op.value
  return whole(price * (1 + op.value / 100))
}

function newSale(price: number, op: SalePriceOp) {
  if (op.mode === "clear") return null
  if (op.mode === "set") return op.value
  return whole(price * (1 - op.value / 100))
}

export function compute(before: Money, ops: Ops): Computed {
  const problems: string[] = []
  let price = before.price
  let salePrice = before.salePrice
  let stock = before.stock

  if (ops.price) {
    price = newPrice(before.price, ops.price)
    if (!Number.isInteger(price) || price < 1) {
      problems.push("The price must be at least 1.")
    } else if (price > LIMITS.maxPrice) {
      problems.push("The price would be too high.")
    }
  }
  if (ops.salePrice) salePrice = newSale(price, ops.salePrice)
  if (salePrice !== null) {
    if (!Number.isInteger(salePrice) || salePrice < 1) {
      problems.push("The discounted price must be at least 1.")
    } else if (salePrice >= price) {
      problems.push("The discounted price must be lower than the price.")
    }
  }
  if (ops.stock) {
    stock =
      ops.stock.mode === "set"
        ? ops.stock.value
        : before.stock + ops.stock.value
    if (!Number.isInteger(stock) || stock < 0) {
      problems.push("Stock would go below 0.")
    } else if (stock > MAX_STOCK) {
      problems.push("Stock would be too high.")
    }
  }
  return { after: { price, salePrice, stock }, problems }
}

export const sameMoney = (a: Money, b: Money) =>
  a.price === b.price && a.salePrice === b.salePrice && a.stock === b.stock
