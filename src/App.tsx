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
import { usePath, useRoute, type Route } from "@/lib/route"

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
    case "not-found":
      return <NotFoundPage />
  }
}

export default function App() {
  const route = useRoute()
  const path = usePath()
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
