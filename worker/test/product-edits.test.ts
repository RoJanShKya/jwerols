import { describe, expect, it } from "vitest"

import { LIMITS, MAX_STOCK, type Money } from "../../shared/api"
import { compute, sameMoney } from "../product-edits"

// The arithmetic of price and stock edits (AD2-4), without a database.

const ring: Money = { price: 5000, salePrice: null, stock: 10 }
const onSale: Money = { price: 5000, salePrice: 4000, stock: 10 }

describe("price", () => {
  it("sets, adds and changes by a percentage, in whole rupees", () => {
    expect(
      compute(ring, { price: { mode: "set", value: 6000 } }).after.price
    ).toBe(6000)
    expect(
      compute(ring, { price: { mode: "add", value: -500 } }).after.price
    ).toBe(4500)
    expect(
      compute(ring, { price: { mode: "percent", value: 10 } }).after.price
    ).toBe(5500)
    expect(
      compute(ring, { price: { mode: "percent", value: -10 } }).after.price
    ).toBe(4500)
    // 999 * 1.15 = 1148.85, rounded to the nearest rupee.
    expect(
      compute(
        { ...ring, price: 999 },
        { price: { mode: "percent", value: 15 } }
      ).after.price
    ).toBe(1149)
  })

  it("blocks a price below 1 or above the limit, and keeps the numbers readable", () => {
    const low = compute(ring, { price: { mode: "add", value: -5000 } })
    expect(low.problems).toEqual(["The price must be at least 1."])
    const high = compute(ring, {
      price: { mode: "set", value: LIMITS.maxPrice + 1 },
    })
    expect(high.problems).toEqual(["The price would be too high."])
    expect(
      compute(ring, { price: { mode: "percent", value: -99 } }).problems
    ).toEqual([])
    expect(
      compute(
        { ...ring, price: 40 },
        { price: { mode: "percent", value: -99 } }
      ).problems
    ).toEqual(["The price must be at least 1."])
  })
})

describe("sale price", () => {
  it("sets, takes a percentage off the new price, and clears", () => {
    expect(
      compute(ring, { salePrice: { mode: "set", value: 4000 } }).after.salePrice
    ).toBe(4000)
    expect(
      compute(ring, { salePrice: { mode: "percentOff", value: 20 } }).after
        .salePrice
    ).toBe(4000)
    expect(
      compute(onSale, { salePrice: { mode: "clear" } }).after.salePrice
    ).toBeNull()
    // Percent off follows a price change made in the same edit.
    const both = compute(ring, {
      price: { mode: "set", value: 1000 },
      salePrice: { mode: "percentOff", value: 10 },
    })
    expect(both.after).toEqual({ price: 1000, salePrice: 900, stock: 10 })
  })

  it("blocks a sale price that is not below the price, or is below 1", () => {
    expect(
      compute(ring, { salePrice: { mode: "set", value: 5000 } }).problems
    ).toEqual(["The discounted price must be lower than the price."])
    expect(
      compute(ring, { salePrice: { mode: "set", value: 6000 } }).problems
    ).toHaveLength(1)
    expect(
      compute(
        { ...ring, price: 10 },
        { salePrice: { mode: "percentOff", value: 99 } }
      ).problems
    ).toEqual(["The discounted price must be at least 1."])
  })

  it("blocks a price drop that would leave the existing sale price too high", () => {
    const r = compute(onSale, { price: { mode: "set", value: 3500 } })
    expect(r.problems).toEqual(["The discounted price must be lower than the price."])
    // ...unless the same edit clears or lowers the sale.
    expect(
      compute(onSale, {
        price: { mode: "set", value: 3500 },
        salePrice: { mode: "clear" },
      }).problems
    ).toEqual([])
  })
})

describe("stock", () => {
  it("sets and adds", () => {
    expect(
      compute(ring, { stock: { mode: "set", value: 3 } }).after.stock
    ).toBe(3)
    expect(
      compute(ring, { stock: { mode: "add", value: 5 } }).after.stock
    ).toBe(15)
    expect(
      compute(ring, { stock: { mode: "add", value: -10 } }).after.stock
    ).toBe(0)
  })

  it("blocks stock below 0 or above the limit", () => {
    expect(
      compute(ring, { stock: { mode: "add", value: -11 } }).problems
    ).toEqual(["Stock would go below 0."])
    expect(
      compute(ring, { stock: { mode: "add", value: MAX_STOCK } }).problems
    ).toEqual(["Stock would be too high."])
  })
})

describe("no change", () => {
  it("is recognised, and an untouched product never has a problem", () => {
    const same = compute(ring, {
      price: { mode: "set", value: 5000 },
      stock: { mode: "add", value: 0 },
    })
    expect(same.problems).toEqual([])
    expect(sameMoney(ring, same.after)).toBe(true)
    expect(
      sameMoney(
        ring,
        compute(ring, { stock: { mode: "set", value: 11 } }).after
      )
    ).toBe(false)
    expect(sameMoney(onSale, { ...onSale, salePrice: null })).toBe(false)
  })

  it("collects every problem, not just the first", () => {
    const r = compute(ring, {
      price: { mode: "set", value: 100 },
      salePrice: { mode: "set", value: 200 },
      stock: { mode: "add", value: -99 },
    })
    expect(r.problems).toHaveLength(2)
  })
})
