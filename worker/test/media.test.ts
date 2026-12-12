import { describe, expect, it } from "vitest"
import { parseRange } from "../routes/media"

// Safari only plays a video if the server can send byte ranges.
describe("parseRange", () => {
  it("reads a closed range", () => {
    expect(parseRange("bytes=0-99", 1000)).toEqual({ start: 0, end: 99 })
  })

  it("reads an open-ended range (what Safari sends first)", () => {
    expect(parseRange("bytes=0-", 1000)).toEqual({ start: 0, end: 999 })
    expect(parseRange("bytes=500-", 1000)).toEqual({ start: 500, end: 999 })
  })

  it("clamps an end past the file", () => {
    expect(parseRange("bytes=900-5000", 1000)).toEqual({ start: 900, end: 999 })
  })

  it("reads a suffix range", () => {
    expect(parseRange("bytes=-100", 1000)).toEqual({ start: 900, end: 999 })
    expect(parseRange("bytes=-5000", 1000)).toEqual({ start: 0, end: 999 })
  })

  it("sends the whole file when there is no usable range", () => {
    expect(parseRange(null, 1000)).toBeNull()
    expect(parseRange("items=0-5", 1000)).toBeNull()
    expect(parseRange("bytes=-", 1000)).toBeNull()
    expect(parseRange("bytes=0-1,5-9", 1000)).toBeNull()
  })

  it("rejects a range outside the file", () => {
    expect(parseRange("bytes=1000-", 1000)).toBe("unsatisfiable")
    expect(parseRange("bytes=500-100", 1000)).toBe("unsatisfiable")
    expect(parseRange("bytes=-0", 1000)).toBe("unsatisfiable")
  })
})
