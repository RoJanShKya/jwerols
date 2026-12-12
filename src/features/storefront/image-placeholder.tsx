import { Gem } from "lucide-react"

import { cn } from "@/lib/utils"

// A stand-in for product photography (4:5, hidden from screen readers).
export function ImagePlaceholder({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex aspect-[4/5] w-full items-center justify-center rounded-xl bg-muted text-subtle-foreground",
        className
      )}
    >
      <Gem className="size-8" />
    </div>
  )
}
