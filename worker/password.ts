// Password hashing and session tokens with WebCrypto only (docs/SECURITY.md
// §1). PBKDF2-SHA256, a random 16-byte salt per password and 100,000
// iterations (the Workers runtime maximum). The iteration count is stored so
// it can be raised later.

export const PBKDF2_ITERATIONS = 100_000
const encoder = new TextEncoder()

export const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")

export function fromBase64Url(text: string) {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/")
  return Uint8Array.from(
    atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)),
    (ch) => ch.charCodeAt(0)
  )
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey(
    "raw",
    // NFKC: the same password typed on a phone and on a laptop can be made of
    // different Unicode pieces (an "é" as one character or as e + accent).
    encoder.encode(password.normalize("NFKC")),
    "PBKDF2",
    false,
    ["deriveBits"]
  )
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations },
      key,
      256
    )
  )
}

export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return {
    hash: toBase64Url(await pbkdf2(password, salt, PBKDF2_ITERATIONS)),
    salt: toBase64Url(salt),
    iterations: PBKDF2_ITERATIONS,
  }
}

/** Constant time for equal lengths. */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!
  return diff === 0
}

const DUMMY_SALT = new Uint8Array(16)

/** For an unknown email `stored` is null: the same work is still done, so the
 *  time taken doesn't reveal whether an account exists. */
export async function verifyPassword(
  password: string,
  stored: {
    hash: string
    salt: string
    iterations: number
  } | null
) {
  if (!stored) {
    await pbkdf2(password, DUMMY_SALT, PBKDF2_ITERATIONS)
    return false
  }
  return timingSafeEqual(
    await pbkdf2(password, fromBase64Url(stored.salt), stored.iterations),
    fromBase64Url(stored.hash)
  )
}

export const newSessionToken = () =>
  toBase64Url(crypto.getRandomValues(new Uint8Array(32)))

export async function hashToken(token: string) {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(token))
  )
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("")
}

// No 0/O, 1/l/I: easy to read out loud or copy from a note.
const READABLE = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"

/** A temporary password for an invite or a reset: readable characters, drawn
 *  without modulo bias (bytes that would favour the first characters are
 *  skipped). 12 characters is about 70 bits. */
export function temporaryPassword(length = 12) {
  const limit = 256 - (256 % READABLE.length)
  let out = ""
  while (out.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(32))) {
      if (byte < limit && out.length < length)
        out += READABLE[byte % READABLE.length]
    }
  }
  return out
}
