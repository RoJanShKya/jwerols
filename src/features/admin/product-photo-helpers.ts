import {
  IMAGE_LIMITS,
  IMAGE_TYPES,
  type AdminImagesResponse,
} from "@shared/api"

import { errorMessage, post } from "@/lib/api"

// Getting a photo ready in the browser before it is sent: phone photos are
// often 4000 pixels wide and 5 MB or more, far more than the shop shows.

/** The longest side we keep, in pixels. */
export const MAX_SIDE = 1600
const KEEP_AS_IS = 1.5 * 1024 * 1024

const accepted = new Set(Object.values(IMAGE_TYPES))

function loadBitmap(file: File) {
  return createImageBitmap(file, { imageOrientation: "from-image" })
}

/** The file to upload: small photos as they are, big ones scaled down and
 *  saved as JPEG. Throws a plain message when it isn't a usable photo. */
export async function preparePhoto(file: File): Promise<File> {
  if (!accepted.has(file.type)) {
    throw new Error("Use a JPG, PNG or WebP photo.")
  }
  let bitmap: ImageBitmap
  try {
    bitmap = await loadBitmap(file)
  } catch {
    throw new Error("That photo can't be opened. Try another file.")
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  if (scale === 1 && file.size <= KEEP_AS_IS) {
    bitmap.close()
    return file
  }
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.85)
  )
  if (!blob || blob.size > IMAGE_LIMITS.maxBytes) {
    throw new Error("That photo is too big. The limit is 5 MB.")
  }
  const base = file.name.replace(/\.[^.]*$/, "") || "photo"
  return new File([blob], `${base}.jpg`, { type: "image/jpeg" })
}

/** A starting description the admin can improve: "Pearl bracelet, photo 2". */
export function defaultAlt(productName: string, position: number) {
  const name = productName.trim().slice(0, 100)
  return position <= 1 ? name : `${name}, photo ${position}`
}

// Photos chosen for a product that does not exist yet (product-photos-new).
export type DraftPhoto = { id: string; file: File; url: string }

/** Send the photos one after the other so they keep their order. Stops at the
 *  first one that fails and says how many went through. */
export async function uploadDraftPhotos(
  productId: string,
  productName: string,
  photos: DraftPhoto[],
  onProgress: (done: number) => void
): Promise<{ done: number; problem: string | null }> {
  let done = 0
  for (const photo of photos) {
    onProgress(done)
    try {
      const form = new FormData()
      form.append("file", photo.file)
      form.append("alt", defaultAlt(productName, done + 1))
      // The server puts each photo after the last one (MAX(sort_order) + 1),
      // so sending them together could shuffle the order and the cover.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop -- order depends on arrival, see above
      await post<AdminImagesResponse>(
        `/api/admin/products/${productId}/images`,
        form
      )
      done += 1
    } catch (caught) {
      return { done, problem: errorMessage(caught) }
    }
  }
  return { done, problem: null }
}
