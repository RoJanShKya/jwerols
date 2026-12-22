import { useRef, useState } from "react"
import {
  IMAGE_LIMITS,
  type AdminImage,
  type AdminImagesResponse,
} from "@shared/api"
import { ArrowLeft, ArrowRight, ImagePlus, Trash2 } from "lucide-react"

import { FormAlert } from "@/components/form-field"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  defaultAlt,
  preparePhoto,
} from "@/features/admin/product-photo-helpers"
import { del, errorMessage, patch, post, put } from "@/lib/api"
import { notify } from "@/lib/notify"
import { invalidate, setResource, useResource } from "@/lib/resource"

// The photos of one product: add (several at once, phone camera too), describe,
// choose the cover by order, remove. Each change saves at once; this panel is
// separate from the product form, so it has its own Save-free flow.

const API = "/api/admin/products"

type Props = { productId: string; productName: string }

function useImages(productId: string) {
  const path = `${API}/${productId}/images`
  const res = useResource<AdminImagesResponse>(path)
  // The server answers every change with the whole list: show it at once.
  const apply = (next: AdminImagesResponse) => {
    setResource(path, next)
    // The product's photo count (the publish checklist) and the list.
    invalidate(`${API}/${productId}`)
    invalidate(API)
  }
  return { images: res.data?.images, error: res.error, apply, path }
}

function PhotoCard({
  image,
  index,
  count,
  busy,
  onAlt,
  onMove,
  onRemove,
}: {
  image: AdminImage
  index: number
  count: number
  busy: boolean
  onAlt: (alt: string) => void
  onMove: (direction: -1 | 1) => void
  onRemove: () => void
}) {
  const [alt, setAlt] = useState(image.alt)
  const changed = alt.trim() !== image.alt
  return (
    <li className="space-y-2 rounded-lg border p-2">
      <div className="relative aspect-[4/5] overflow-hidden rounded-md bg-muted">
        <img
          src={image.url}
          alt={image.alt}
          loading="lazy"
          className="size-full object-cover"
        />
        {index === 0 && (
          <Badge className="absolute top-2 left-2" variant="secondary">
            Cover
          </Badge>
        )}
      </div>
      <label className="sr-only" htmlFor={`alt-${image.id}`}>
        Description of photo {index + 1}
      </label>
      <Input
        id={`alt-${image.id}`}
        value={alt}
        maxLength={IMAGE_LIMITS.altMax}
        onChange={(event) => setAlt(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && changed && alt.trim()) {
            event.preventDefault()
            onAlt(alt.trim())
          }
        }}
      />
      <div className="flex flex-wrap items-center gap-1">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!changed || !alt.trim() || busy}
          onClick={() => onAlt(alt.trim())}
        >
          Save text
        </Button>
        <div className="ml-auto flex items-center">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={`Move photo ${index + 1} earlier`}
            aria-disabled={index === 0 || busy}
            className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
            onClick={() => index > 0 && !busy && onMove(-1)}
          >
            <ArrowLeft aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={`Move photo ${index + 1} later`}
            aria-disabled={index === count - 1 || busy}
            className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
            onClick={() => index < count - 1 && !busy && onMove(1)}
          >
            <ArrowRight aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={`Remove photo ${index + 1}`}
            disabled={busy}
            onClick={onRemove}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      </div>
    </li>
  )
}

export function ProductPhotos({ productId, productName }: Props) {
  const { images, error, apply, path } = useImages(productId)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [removing, setRemoving] = useState<AdminImage | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const count = images?.length ?? 0
  const room = IMAGE_LIMITS.maxPerProduct - count

  async function run(work: () => Promise<AdminImagesResponse>) {
    setBusy(true)
    setProblem(null)
    try {
      apply(await work())
    } catch (caught) {
      setProblem(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  async function upload(files: File[]) {
    const chosen = files.slice(0, room)
    if (files.length > chosen.length) {
      notify("Some photos were left out", {
        type: "info",
        description: `A product can have up to ${IMAGE_LIMITS.maxPerProduct} photos.`,
      })
    }
    setBusy(true)
    setProblem(null)
    try {
      // One after the other, so the photos keep the order they were chosen in.
      await chosen.reduce(
        (previous, file, i) =>
          previous.then(async () => {
            setProgress(`Uploading ${i + 1} of ${chosen.length}…`)
            const form = new FormData()
            form.append("file", await preparePhoto(file))
            form.append("alt", defaultAlt(productName, count + i + 1))
            apply(await post<AdminImagesResponse>(path, form))
          }),
        Promise.resolve()
      )
      if (chosen.length > 0) {
        notify(chosen.length === 1 ? "Photo added" : "Photos added", {
          description: "Check each description, then save it.",
        })
      }
    } catch (caught) {
      setProblem(errorMessage(caught))
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  function move(index: number, direction: -1 | 1) {
    if (!images) return
    const ids = images.map((i) => i.id)
    const [item] = ids.splice(index, 1)
    ids.splice(index + direction, 0, item as string)
    void run(() => put<AdminImagesResponse>(`${path}/order`, { ids }))
  }

  return (
    <section
      aria-label="Photos"
      className="space-y-4 rounded-xl border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h2 className="text-sm font-medium">Photos</h2>
          <p className="text-meta text-muted-foreground">
            The first photo is the cover. A product needs one to be published.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ml-auto"
          disabled={busy || room <= 0}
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
            if (files.length > 0) void upload(files)
          }}
        />
      </div>
      {progress && (
        <p role="status" className="text-sm text-muted-foreground">
          {progress}
        </p>
      )}
      {problem && <FormAlert>{problem}</FormAlert>}
      {error && !images && <FormAlert>{errorMessage(error)}</FormAlert>}
      {images && images.length === 0 && (
        <p className="text-sm text-muted-foreground">No photos yet.</p>
      )}
      {images && images.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {images.map((image, index) => (
            <PhotoCard
              // The text box starts again from the saved text after a save.
              key={`${image.id}:${image.alt}`}
              image={image}
              index={index}
              count={images.length}
              busy={busy}
              onAlt={(alt) =>
                void run(() =>
                  patch<AdminImagesResponse>(`${path}/${image.id}`, { alt })
                ).then(() => notify("Description saved"))
              }
              onMove={(direction) => move(index, direction)}
              onRemove={() => setRemoving(image)}
            />
          ))}
        </ul>
      )}
      <AlertDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this photo?</AlertDialogTitle>
            <AlertDialogDescription>
              It is deleted for good. A published product needs at least one
              photo, so the last one can't be removed until you unpublish it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const target = removing
                setRemoving(null)
                if (target) {
                  void run(() =>
                    del<AdminImagesResponse>(`${path}/${target.id}`)
                  )
                }
              }}
            >
              Remove photo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
