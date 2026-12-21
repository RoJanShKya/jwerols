import { describe, expect, it } from "vitest"
import { parseRange, sliceStream } from "../routes/media"

// A stream that arrives in the given pieces, like a file being read.
function streamOf(...pieces: number[][]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const piece of pieces) controller.enqueue(new Uint8Array(piece))
      controller.close()
    },
  })
}

async function read(stream: ReadableStream<Uint8Array>) {
  const bytes: number[] = []
  const reader = stream.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return bytes
    bytes.push(...value)
  }
}

describe("sliceStream", () => {
  const file = () => streamOf([0, 1, 2], [3, 4, 5], [6, 7, 8, 9])

  it("passes on only the asked bytes, across pieces", async () => {
    expect(await read(sliceStream(file(), 2, 7))).toEqual([2, 3, 4, 5, 6, 7])
  })

  it("starts inside the first piece and stops inside the last", async () => {
    expect(await read(sliceStream(file(), 1, 1))).toEqual([1])
    expect(await read(sliceStream(file(), 8, 9))).toEqual([8, 9])
  })

  it("can send everything", async () => {
    expect(await read(sliceStream(file(), 0, 9))).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
    ])
  })
})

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
