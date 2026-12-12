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

export const media = new Hono<AppEnv>()

media.get("/media/*", async (c) => {
  // Ask for the whole asset; the slicing happens here.
  const asset = await c.env.ASSETS.fetch(new Request(c.req.url))
  const type = asset.headers.get("Content-Type") ?? ""
  // A missing file would otherwise come back as the app's index.html (the
  // single-page-app fallback) with status 200.
  if (!asset.ok || !/^(video|image)\//.test(type)) return notFound()

  const headers = new Headers({
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400",
  })
  const size = Number(asset.headers.get("Content-Length"))
  if (!asset.body || !Number.isFinite(size) || size <= 0) {
    // No length to slice by: send the file whole.
    return new Response(asset.body, { status: 200, headers })
  }

  const range = parseRange(c.req.header("Range") ?? null, size)
  if (range === "unsatisfiable") {
    headers.set("Content-Range", `bytes */${size}`)
    return new Response(null, { status: 416, headers })
  }
  if (range === null) {
    headers.set("Content-Length", String(size))
    const { readable, writable } = new FixedLengthStream(size)
    void asset.body.pipeTo(writable).catch(() => undefined)
    return new Response(readable, { status: 200, headers })
  }
  const length = range.end - range.start + 1
  headers.set("Content-Range", `bytes ${range.start}-${range.end}/${size}`)
  headers.set("Content-Length", String(length))
  // A fixed-length stream makes the Worker declare the exact size (a plain
  // stream would be sent chunked, with no Content-Length, which Safari
  // dislikes for video).
  const { readable, writable } = new FixedLengthStream(length)
  void sliceStream(asset.body, range.start, range.end)
    .pipeTo(writable)
    .catch(() => undefined)
  return new Response(readable, { status: 206, headers })
})
