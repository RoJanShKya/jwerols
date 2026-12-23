import { useEffect, useRef, useState } from "react"
import { IMAGE_LIMITS, type AdminImagesResponse } from "@shared/api"
import { ArrowLeft, ArrowRight, ImagePlus, Trash2 } from "lucide-react"

import { FormAlert } from "@/components/form-field"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  defaultAlt,
  preparePhoto,
} from "@/features/admin/product-photo-helpers"
import { errorMessage, post } from "@/lib/api"

// Photos for a product that does not exist yet. They are chosen and checked
// here, shown from the computer's memory, and sent right after the product is
// added (a photo needs the product's id). The first photo is the cover.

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

export function NewProductPhotos({
  photos,
  onChange,
  disabled,
}: {
  photos: DraftPhoto[]
  onChange: (next: DraftPhoto[]) => void
  disabled: boolean
}) {
  const picker = useRef<HTMLInputElement>(null)
  const latest = useRef(photos)
  const [checking, setChecking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const room = IMAGE_LIMITS.maxPerProduct - photos.length

  useEffect(() => {
    latest.current = photos
  }, [photos])
  // Let the browser forget the previews when the form goes away.
  useEffect(
    () => () => latest.current.forEach((p) => URL.revokeObjectURL(p.url)),
    []
  )

  async function choose(files: File[]) {
    setChecking(true)
    setProblem(null)
    const added: DraftPhoto[] = []
    let first: string | null = null
    for (const file of files.slice(0, room)) {
      try {
        const ready = await preparePhoto(file)
        added.push({
          id: crypto.randomUUID(),
          file: ready,
          url: URL.createObjectURL(ready),
        })
      } catch (caught) {
        first ??= `${file.name}: ${errorMessage(caught)}`
      }
    }
    if (files.length > room) {
      first ??= `A product can have up to ${IMAGE_LIMITS.maxPerProduct} photos.`
    }
    setProblem(first)
    if (added.length > 0) onChange([...photos, ...added])
    setChecking(false)
  }

  function move(index: number, direction: -1 | 1) {
    const next = [...photos]
    const [item] = next.splice(index, 1)
    next.splice(index + direction, 0, item as DraftPhoto)
    onChange(next)
  }

  function remove(photo: DraftPhoto) {
    URL.revokeObjectURL(photo.url)
    onChange(photos.filter((p) => p.id !== photo.id))
  }

  const locked = disabled || checking
  return (
    <section
      aria-label="Photos"
      className="space-y-4 rounded-xl border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h2 className="text-sm font-medium">Photos</h2>
          <p className="text-meta text-muted-foreground">
            The first photo is the cover. They are added when you add the
            product, and a product needs one to be published.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ml-auto"
          disabled={locked || room <= 0}
          onClick={() => picker.current?.click()}
        >
          <ImagePlus aria-hidden="true" />
          Add photos
        </Button>
        <input
          ref={picker}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          aria-label="Choose photos"
          className="sr-only"
          tabIndex={-1}
          onChange={(event) => {
            const files = [...(event.target.files ?? [])]
            event.target.value = ""
            if (files.length > 0) void choose(files)
          }}
        />
      </div>
      {checking && (
        <p role="status" className="text-sm text-muted-foreground">
          Checking photos…
        </p>
      )}
      {problem && <FormAlert>{problem}</FormAlert>}
      {photos.length === 0 ? (
        <p className="text-sm text-muted-foreground">No photos yet.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {photos.map((photo, index) => (
            <li key={photo.id} className="space-y-2 rounded-lg border p-2">
              <div className="relative aspect-[4/5] overflow-hidden rounded-md bg-muted">
                <img
                  src={photo.url}
                  alt={`Photo ${index + 1}`}
                  className="size-full object-cover"
                />
                {index === 0 && (
                  <Badge className="absolute top-2 left-2" variant="secondary">
                    Cover
                  </Badge>
                )}
              </div>
              <div className="flex items-center justify-end">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Move photo ${index + 1} earlier`}
                  aria-disabled={index === 0 || locked}
                  className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
                  onClick={() => index > 0 && !locked && move(index, -1)}
                >
                  <ArrowLeft aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Move photo ${index + 1} later`}
                  aria-disabled={index === photos.length - 1 || locked}
                  className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
                  onClick={() =>
                    index < photos.length - 1 && !locked && move(index, 1)
                  }
                >
                  <ArrowRight aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Remove photo ${index + 1}`}
                  disabled={locked}
                  onClick={() => remove(photo)}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
