import { useState, type ComponentProps, type ReactNode } from "react"
import { cn } from "@/lib/utils"
import { CircleAlert, Eye, EyeOff } from "lucide-react"

import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"

type InputProps = Omit<ComponentProps<"input">, "value" | "onChange" | "id">

// A labelled text field: label above, the input, then a hint or the error.
// Errors only appear after a submit attempt (the form decides when).
export function FormField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  optional = false,
  password = false,
  ...props
}: {
  id: string
  label: ReactNode
  value: string
  onChange: (value: string) => void
  error?: string
  hint?: ReactNode
  optional?: boolean
  // A password field with a Show password toggle. Paste and password
  // managers keep working (WCAG 3.3.8).
  password?: boolean
} & InputProps) {
  const [shown, setShown] = useState(false)
  // The error takes the hint's place while it shows.
  const showHint = Boolean(hint) && !error
  const describedBy = error
    ? `${id}-error`
    : showHint
      ? `${id}-hint`
      : undefined
  const input = (
    <Input
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-invalid={Boolean(error) || undefined}
      aria-describedby={describedBy}
      {...props}
      type={password ? (shown ? "text" : "password") : props.type}
      className={cn(password && "pr-12 md:pr-11", props.className)}
    />
  )
  return (
    <Field data-invalid={Boolean(error) || undefined}>
      <FieldLabel htmlFor={id}>
        {label}
        {optional && (
          <span className="font-normal text-muted-foreground">(optional)</span>
        )}
      </FieldLabel>
      {password ? (
        <div className="relative">
          {input}
          <span className="absolute inset-y-0 right-1 flex items-center">
            <button
              type="button"
              aria-label="Show password"
              aria-pressed={shown}
              aria-controls={id}
              onClick={() => setShown((value) => !value)}
              className="flex size-11 items-center justify-center rounded-[0.5rem] text-muted-foreground transition-colors duration-200 outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring md:size-8"
            >
              {shown ? (
                <EyeOff className="size-4" aria-hidden="true" />
              ) : (
                <Eye className="size-4" aria-hidden="true" />
              )}
            </button>
          </span>
        </div>
      ) : (
        input
      )}
      {showHint && (
        <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>
      )}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </Field>
  )
}

// A message about the whole form (the server's answer), above its button.
export function FormAlert({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-2.5 rounded-lg bg-destructive/10 px-3.5 py-3 text-sm text-destructive motion-safe:animate-in motion-safe:fade-in",
        className
      )}
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  )
}
