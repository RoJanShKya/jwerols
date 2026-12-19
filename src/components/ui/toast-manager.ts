import { Toast as ToastPrimitive } from "@base-ui/react/toast"

// One manager for the whole app: notify() (src/lib/notify.ts) adds toasts to
// it and <Toaster /> shows them.
export const toast = ToastPrimitive.createToastManager()
