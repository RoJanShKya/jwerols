import { useEffect, useRef, useState } from "react"
import { IMAGE_LIMITS } from "@shared/api"
import { ArrowLeft, ArrowRight, Trash2 } from "lucide-react"

import { FormAlert } from "@/components/form-field"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  preparePhoto,
  type DraftPhoto,
} from "@/features/admin/product-photo-helpers"
import { PhotoPickerHeader } from "@/features/admin/photo-picker-header"
import { errorMessage } from "@/lib/api"

// Photos for a product that does not exist yet. They are chosen and checked
// here, shown from the computer's memory, and sent right after the product is
// added (a photo needs the product's id). The first photo is the cover.

export function NewProductPhotos({
  photos,
  onChange,
  disabled,
}: {
  photos: DraftPhoto[]
  onChange: (next: DraftPhoto[]) => void
  disabled: boolean
}) {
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
        // One at a time on purpose: each full-size photo is decoded into
        // memory, and ten at once can crash a phone's browser.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop -- sequential by design, see above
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
      <PhotoPickerHeader
        description="The first photo is the cover. They are added when you add the product, and a product needs one to be published."
        disabled={locked || room <= 0}
        onFiles={(files) => void choose(files)}
      />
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
                  alt={`Preview ${index + 1} of ${photos.length}`}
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
