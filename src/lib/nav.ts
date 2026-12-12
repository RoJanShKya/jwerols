import { Sparkles, type LucideIcon } from "lucide-react"

import type { Route } from "@/lib/route"

// The sidebar sections, in order. Each one owns the routes that belong to it,
// so the sidebar can mark the current section on nested pages too.
export type NavItem = {
  id: string
  label: string
  icon: LucideIcon
  path: string
  routes: Route["name"][]
}

export const NAV: NavItem[] = [
  {
    id: "welcome",
    label: "Welcome",
    icon: Sparkles,
    path: "/welcome",
    routes: ["welcome"],
  },
]

export function sectionOf(route: Route) {
  return NAV.find((item) => item.routes.includes(route.name))
}
