import { IMAGE_TYPES } from "../shared/api"

// Checks for an uploaded photo. The browser's file name and type are claims;
// the first bytes of the file decide what it is (docs/SECURITY.md §6).

const startsWith = (b: Uint8Array, sig: number[], at = 0) =>
  sig.every((x, i) => b[at + i] === x)
const ascii = (s: string) => [...s].map((ch) => ch.charCodeAt(0))

/** The MIME type of a JPEG, PNG or WebP file from its first bytes, or null. */
export function sniffImage(head: Uint8Array): string | null {
  if (startsWith(head, [0xff, 0xd8, 0xff])) return "image/jpeg"
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png"
  }
  if (startsWith(head, ascii("RIFF")) && startsWith(head, ascii("WEBP"), 8)) {
    return "image/webp"
  }
  return null
}

/** The extension, lower-case, if it is one we accept. */
export function allowedExtension(name: string): string | null {
  const ext = name.split(".").pop()?.toLowerCase() ?? ""
  return name.includes(".") && ext in IMAGE_TYPES ? ext : null
}

/** The file extension that goes with a MIME type. */
export const extensionFor = (mime: string) =>
  mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg"
