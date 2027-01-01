import { useRef, type ReactNode } from "react"
import { ImagePlus } from "lucide-react"

import { Button } from "@/components/ui/button"

// The Photos heading with its "Add photos" button and the hidden file
// picker, shared by a new product's photos and a saved product's gallery.

export function PhotoPickerHeader({
  description,
  disabled,
  onFiles,
}: {
  description: ReactNode
  disabled: boolean
  /** The chosen files, never empty. */
  onFiles: (files: File[]) => void
}) {
  const picker = useRef<HTMLInputElement>(null)
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div>
        <h2 className="text-sm font-medium">Photos</h2>
        <p className="text-meta text-muted-foreground">{description}</p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="ml-auto"
        disabled={disabled}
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
          // Cleared, so choosing the same file again still fires.
          event.target.value = ""
          if (files.length > 0) onFiles(files)
        }}
      />
    </div>
  )
}
