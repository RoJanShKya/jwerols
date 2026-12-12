import { useEffect, useRef, useState, type ComponentProps } from "react"
import { cn } from "@/lib/utils"
import { Check, Copy } from "lucide-react"

import { Button } from "@/components/ui/button"
import { announce } from "@/components/live-region"
import { notify } from "@/lib/notify"

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    notify("Couldn't copy", {
      type: "error",
      description: "Select the text and copy it instead.",
    })
    return false
  }
}

// Swaps to a green tick and "Copied" for about 1.6 s, announced politely.
export function CopyButton({
  text,
  label = "Copy",
  className,
  variant = "ghost",
  size = "sm",
}: {
  text: () => string
  label?: string
  className?: string
} & Pick<ComponentProps<typeof Button>, "variant" | "size">) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        className={cn(copied && "text-success hover:text-success", className)}
        onClick={async () => {
          if (!(await copyText(text()))) return
          setCopied(true)
          announce("Copied")
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => setCopied(false), 1600)
        }}
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {copied ? "Copied" : label}
      </Button>
    </>
  )
}
