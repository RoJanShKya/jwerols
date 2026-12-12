import { Hono } from "hono"
import type { AppEnv } from "../http"

// Safari (iPhone, iPad, Mac) only plays a video when the server can send it
// in byte ranges (HTTP 206). Static assets reply with the whole file, so the
// files in public/media/ are served from here: the Worker reads the asset as
// a stream and passes on just the part the browser asked for, so a large
// video is never held in memory.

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

/** The bytes `start` to `end` (both included) of a stream, passed on as they
 *  arrive. Reading stops once `end` has been sent. */
export function sliceStream(
  body: ReadableStream<Uint8Array>,
  start: number,
  end: number
) {
  let position = 0
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        const chunkStart = position
        position += chunk.byteLength
        if (position <= start) return
        controller.enqueue(
          chunk.subarray(
            Math.max(start - chunkStart, 0),
            Math.min(end + 1 - chunkStart, chunk.byteLength)
          )
        )
        if (position > end) controller.terminate()
      },
    })
  )
}

const notFound = () => new Response("Not found", { status: 404 })

// On Cloudflare the asset reply doesn't always carry a Content-Length header
// we can read, and a range needs the file's size. The first request for a
// file in each Worker instance reads it once to measure it (and answers from
// that copy); every later request streams and never holds the file.
const knownSizes = new Map<string, number>()

// What a reply is made of: the whole file, or the bytes start..end of it.
type Source = {
  size: number
  whole: () => BodyInit
  part: (start: number, end: number) => BodyInit
}

function fromStream(body: ReadableStream<Uint8Array>, size: number): Source {
  // A fixed-length stream makes the Worker declare the exact size (a plain
  // stream would be sent chunked, with no Content-Length, which Safari
  // dislikes for video).
  const fixed = (length: number, from: ReadableStream<Uint8Array>) => {
    const { readable, writable } = new FixedLengthStream(length)
    void from.pipeTo(writable).catch(() => undefined)
    return readable
  }
  return {
    size,
    whole: () => fixed(size, body),
    part: (start, end) => fixed(end - start + 1, sliceStream(body, start, end)),
  }
}

function fromBuffer(bytes: ArrayBuffer): Source {
  return {
    size: bytes.byteLength,
    whole: () => bytes,
    part: (start, end) => bytes.slice(start, end + 1),
  }
}

export const media = new Hono<AppEnv>()

media.get("/media/*", async (c) => {
  // Ask for the whole asset; the slicing happens here.
  const asset = await c.env.ASSETS.fetch(new Request(c.req.url))
  const type = asset.headers.get("Content-Type") ?? ""
  // A missing file would otherwise come back as the app's index.html (the
  // single-page-app fallback) with status 200.
  if (!asset.ok || !asset.body || !/^(video|image)\//.test(type)) {
    return notFound()
  }

  const key = new URL(c.req.url).pathname
  let size = Number(asset.headers.get("Content-Length"))
  if (!Number.isFinite(size) || size <= 0) size = knownSizes.get(key) ?? 0
  let source: Source
  if (size > 0) {
    source = fromStream(asset.body, size)
  } else {
    source = fromBuffer(await asset.arrayBuffer())
    knownSizes.set(key, source.size)
  }

  const headers = new Headers({
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400",
  })
  const range = parseRange(c.req.header("Range") ?? null, source.size)
  if (range === "unsatisfiable") {
    headers.set("Content-Range", `bytes */${source.size}`)
    return new Response(null, { status: 416, headers })
  }
  if (range === null) {
    headers.set("Content-Length", String(source.size))
    return new Response(source.whole(), { status: 200, headers })
  }
  headers.set(
    "Content-Range",
    `bytes ${range.start}-${range.end}/${source.size}`
  )
  headers.set("Content-Length", String(range.end - range.start + 1))
  return new Response(source.part(range.start, range.end), {
    status: 206,
    headers,
  })
})
