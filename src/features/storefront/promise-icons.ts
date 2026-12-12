import { ShieldCheck, Truck, Undo2, type LucideIcon } from "lucide-react"

import type { PROMISES } from "@/features/storefront/data"

// The icon for each shop promise (PROMISES in data.ts), shared by the home
// page and the sign-in pages.
export const PROMISE_ICONS: Record<
  (typeof PROMISES)[number]["icon"],
  LucideIcon
> = {
  delivery: Truck,
  returns: Undo2,
  warranty: ShieldCheck,
}
