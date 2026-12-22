import { describe, expect, it } from "vitest"

import { csvCell, parseCsv, readCell, toCsv } from "../csv"

describe("parseCsv", () => {
  it("reads quotes, commas and new lines inside cells, CRLF, a BOM and blank lines", () => {
    const text = '\uFEFFa,b\r\n"x, y","say ""hi""\nthere"\r\n\r\nlast,\r\n'
    expect(parseCsv(text)).toEqual({
      rows: [
        ["a", "b"],
        ["x, y", 'say "hi"\nthere'],
        ["last", ""],
      ],
    })
  })
  it("refuses a quote that never closes", () => {
    expect(parseCsv('a,"b')).toHaveProperty("error")
  })
  it("reads a final row with no new line, and an empty file", () => {
    expect(parseCsv("a,b\n1,2")).toEqual({
      rows: [
        ["a", "b"],
        ["1", "2"],
      ],
    })
    expect(parseCsv("")).toEqual({ rows: [] })
  })
})

describe("formula safety", () => {
  it("puts a quote before a cell that a spreadsheet would run, and takes it off again", () => {
    for (const bad of ['=HYPERLINK("x")', "+1", "-1", "@SUM(A1)"]) {
      const written = csvCell(bad)
      expect(written.replace(/^"/, "").startsWith("'")).toBe(true)
      const [[cell]] = (parseCsv(written) as { rows: string[][] }).rows.map(
        (r) => r.map(readCell)
      ) as [[string]]
      expect(cell).toBe(bad)
    }
  })
  it("leaves ordinary text alone", () => {
    expect(csvCell("Gold ring")).toBe("Gold ring")
    expect(readCell("'quoted")).toBe("'quoted")
    expect(toCsv([["a", null, 3]])).toBe("a,,3\r\n")
  })
})
