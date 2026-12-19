import { toast } from "@/components/ui/toast-manager"
import { errorMessage } from "@/lib/api"

// The one toast helper: completed actions ("Saved", "Copied") and failures.
export function notify(
  title: string,
  {
    description,
    type = "success",
    action,
    onClose,
  }: {
    description?: string
    type?: "success" | "error" | "info"
    // A button in the toast, e.g. Undo.
    action?: { label: string; onClick: () => void }
    // Runs when the toast closes (timed out, dismissed or its action used).
    // Work that waits for an Undo belongs here, not on a separate timer: the
    // toast's own timer pauses while it's hovered or has keyboard focus
    // (WCAG 2.2.1), a separate one wouldn't.
    onClose?: () => void
  } = {}
) {
  toast.add({
    title,
    description,
    type,
    actionProps: action
      ? { children: action.label, onClick: action.onClick }
      : undefined,
    // "high" would make Base UI hide the toast from screen readers until it
    // is focused; errors get role="alert" in the Toaster instead.
    priority: "low",
    onClose,
  })
}

export function notifyError(title: string, error: unknown) {
  notify(title, { type: "error", description: errorMessage(error) })
}
