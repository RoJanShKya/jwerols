import {
  FolderTree,
  History,
  LayoutDashboard,
  Package,
  ShieldUser,
  Sparkles,
  type LucideIcon,
} from "lucide-react"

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

// The admin area has its own sidebar (src/features/admin/).
export const ADMIN_NAV: NavItem[] = [
  {
    id: "today",
    label: "Today",
    icon: LayoutDashboard,
    path: "/admin",
    routes: ["admin"],
  },
  {
    id: "products",
    label: "Products",
    icon: Package,
    path: "/admin/products",
    routes: ["admin-products", "admin-product-new", "admin-product"],
  },
  {
    id: "categories",
    label: "Categories",
    icon: FolderTree,
    path: "/admin/categories",
    routes: ["admin-categories"],
  },
  // Moves under Settings when AD6-1 builds that page; the address stays.
  {
    id: "audit",
    label: "Activity",
    icon: History,
    path: "/admin/audit",
    routes: ["admin-audit"],
  },
  {
    id: "admins",
    label: "Admins",
    icon: ShieldUser,
    path: "/admin/admins",
    routes: ["admin-admins"],
  },
]

export function sectionOf(route: Route, items: NavItem[] = NAV) {
  return items.find((item) => item.routes.includes(route.name))
}
