import { Hono } from "hono"
import type { AppEnv } from "../http"

// Safari (iPhone, iPad, Mac) only plays a video when the server can send it
// in byte ranges (HTTP 206). Static assets reply with the whole file, so the
// files in public/media/ are served from here: the Worker reads the asset
// and returns just the part the browser asked for.

export type ByteRange = { start: number; end: number } | "unsatisfiable" | null

/** Reads a `Range: bytes=…` header for a file of `size` bytes. `null` means
 *  no (usable) range was asked for, so the whole file is sent. */
export function parseRange(header: string | null, size: number): ByteRange {
  const match = header?.match(/^bytes=(\d*)-(\d*)$/)
  if (!match || (match[1] === "" && match[2] === "")) return null
  let start: number
  let end: number
  if (match[1] === "") {
    // "-500" is the last 500 bytes.
    const length = Number(match[2])
    if (length === 0) return "unsatisfiable"
    start = Math.max(0, size - length)
    end = size - 1
  } else {
    start = Number(match[1])
    end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1)
  }
  if (start >= size || start > end) return "unsatisfiable"
  return { start, end }
}

export const media = new Hono<AppEnv>()

media.get("/media/*", async (c) => {
  // Ask for the whole asset; the slicing happens here.
  const asset = await c.env.ASSETS.fetch(new Request(c.req.url))
  if (!asset.ok) return asset

  const bytes = await asset.arrayBuffer()
  const size = bytes.byteLength
  const headers = new Headers({
    "Content-Type": asset.headers.get("Content-Type") ?? "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400",
  })

  const range = parseRange(c.req.header("Range") ?? null, size)
  if (range === "unsatisfiable") {
    headers.set("Content-Range", `bytes */${size}`)
    return new Response(null, { status: 416, headers })
  }
  if (range === null) {
    headers.set("Content-Length", String(size))
    return new Response(bytes, { status: 200, headers })
  }
  headers.set("Content-Range", `bytes ${range.start}-${range.end}/${size}`)
  headers.set("Content-Length", String(range.end - range.start + 1))
  return new Response(bytes.slice(range.start, range.end + 1), {
    status: 206,
    headers,
  })
})
