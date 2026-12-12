import type { ComponentProps } from "react"
import { cn } from "@/lib/utils"

import { NativeSelect } from "@/components/ui/native-select"

// The native select at the app's control size: 40 px high with the 10 px
// corner that inputs and buttons use. Native, so it works well on phones and
// with screen readers.
export function FormSelect({
  className,
  compact = false,
  ...props
}: ComponentProps<typeof NativeSelect> & { compact?: boolean }) {
  return (
    <NativeSelect
      className={cn(
        "[&_select]:rounded-lg [&_select]:bg-background [&_select]:pl-3.5 dark:[&_select]:bg-input/30",
        compact ? "[&_select]:h-9" : "w-full [&_select]:h-10",
        className
      )}
      {...props}
    />
  )
}
