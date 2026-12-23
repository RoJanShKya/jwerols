import { lazy, Suspense, useEffect } from "react"

import { AppShell } from "@/components/app-shell"
import { ChunkBoundary } from "@/components/chunk-boundary"
import { NotFoundPage } from "@/components/states"
import { AccountPage } from "@/features/account/account-page"
import { WishlistPage } from "@/features/account/wishlist-page"
import { LoginPage, SignupPage } from "@/features/auth/auth-pages"
import { HomePage } from "@/features/storefront/home-page"
import { ProductPage } from "@/features/storefront/product-page"
import { ShopPage } from "@/features/storefront/shop-page"
import { StorefrontLayout } from "@/features/storefront/storefront-layout"
import { WelcomePage } from "@/features/welcome/welcome-page"
import { useAuth } from "@/lib/auth"
import { navigate, usePath, useRoute, type Route } from "@/lib/route"

// The admin area and the new-password page load on first visit only:
// shoppers never download them.
const AdminLayout = lazy(() =>
  import("@/features/admin/admin-layout").then((m) => ({
    default: m.AdminLayout,
  }))
)
const TodayPage = lazy(() =>
  import("@/features/admin/today-page").then((m) => ({ default: m.TodayPage }))
)
const AdminsPage = lazy(() =>
  import("@/features/admin/admins-page").then((m) => ({
    default: m.AdminsPage,
  }))
)
const ProductsPage = lazy(() =>
  import("@/features/admin/products-page").then((m) => ({
    default: m.ProductsPage,
  }))
)
const ProductEditorPage = lazy(() =>
  import("@/features/admin/product-editor-page").then((m) => ({
    default: m.ProductEditorPage,
  }))
)
const CategoriesPage = lazy(() =>
  import("@/features/admin/categories-page").then((m) => ({
    default: m.CategoriesPage,
  }))
)
const NewPasswordPage = lazy(() =>
  import("@/features/admin/new-password-page").then((m) => ({
    default: m.NewPasswordPage,
  }))
)

// Pages are chosen by path (src/lib/route.ts). Large pages can load on
// first visit with React.lazy + <Suspense>; ChunkBoundary covers a stale
// chunk after a deploy.
function page(route: Route) {
  switch (route.name) {
    case "home":
      return <HomePage />
    case "shop":
      return <ShopPage slug={route.slug} />
    case "search":
      return <ShopPage slug={null} searching />
    case "product":
      return <ProductPage slug={route.slug} />
    case "login":
      return <LoginPage />
    case "signup":
      return <SignupPage />
    case "account":
      return <AccountPage />
    case "wishlist":
      return <WishlistPage />
    case "welcome":
      return <WelcomePage />
    case "new-password":
      return <NewPasswordPage />
    case "admin":
      return <TodayPage />
    case "admin-admins":
      return <AdminsPage />
    case "admin-products":
      return <ProductsPage />
    case "admin-product-new":
      return <ProductEditorPage id={null} />
    case "admin-product":
      return <ProductEditorPage id={route.id} />
    case "admin-categories":
      return <CategoriesPage />
    case "not-found":
      return <NotFoundPage />
  }
}

export default function App() {
  const route = useRoute()
  const path = usePath()
  const { user } = useAuth()
  // A temporary password has to be replaced before anything else works.
  const mustChange = user?.mustChangePassword === true
  useEffect(() => {
    if (mustChange && route.name !== "new-password") {
      navigate("/new-password", { replace: true })
    }
  }, [mustChange, route.name])
  if (route.name === "new-password" || mustChange) {
    return (
      <ChunkBoundary resetKey={path}>
        <Suspense fallback={null}>
          <NewPasswordPage />
        </Suspense>
      </ChunkBoundary>
    )
  }
  if (
    route.name === "admin" ||
    route.name === "admin-admins" ||
    route.name === "admin-products" ||
    route.name === "admin-product-new" ||
    route.name === "admin-product" ||
    route.name === "admin-categories"
  ) {
    return (
      <ChunkBoundary resetKey={path}>
        <Suspense fallback={null}>
          <AdminLayout>
            <Suspense fallback={null}>{page(route)}</Suspense>
          </AdminLayout>
        </Suspense>
      </ChunkBoundary>
    )
  }
  // The shop front has its own header and footer; the sidebar shell is for
  // the other pages (and, later, the admin area).
  if (
    route.name === "home" ||
    route.name === "shop" ||
    route.name === "search" ||
    route.name === "product" ||
    route.name === "login" ||
    route.name === "signup" ||
    route.name === "account" ||
    route.name === "wishlist"
  ) {
    return (
      <StorefrontLayout>
        <ChunkBoundary resetKey={path}>{page(route)}</ChunkBoundary>
      </StorefrontLayout>
    )
  }
  return (
    <AppShell>
      <ChunkBoundary resetKey={path}>{page(route)}</ChunkBoundary>
    </AppShell>
  )
}
