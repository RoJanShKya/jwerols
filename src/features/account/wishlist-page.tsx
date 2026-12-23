import { useEffect, useRef } from "react"
import { Heart } from "lucide-react"
import type { WishlistResponse } from "@shared/api"

import { EmptyState, ErrorState } from "@/components/states"
import { buttonVariants } from "@/components/ui/button-variants"
import { AccountFrame } from "@/features/account/account-frame"
import { ProductCard } from "@/features/storefront/product-card"
import { ProductGridSkeleton } from "@/features/storefront/product-results"
import { useResource } from "@/lib/resource"
import { onLinkClick } from "@/lib/route"
import { WISHLIST } from "@/lib/wishlist"

// /account/wishlist: the products this person saved, newest first. The heart
// on each one takes it off the list (with Undo).
export function WishlistPage() {
  return (
    <AccountFrame current="wishlist" documentTitle="Wishlist">
      <Wishlist />
    </AccountFrame>
  )
}

function Wishlist() {
  const list = useResource<WishlistResponse>(WISHLIST)
  const products = list.data?.products
  const heading = useRef<HTMLHeadingElement>(null)
  const count = useRef(products?.length ?? 0)

  // Taking the last-focused heart off the list removes it from the page, which
  // would drop the keyboard to the top of the document. Land on the heading.
  useEffect(() => {
    const now = products?.length ?? 0
    const active = document.activeElement
    if (
      now < count.current &&
      (!active || active === document.body || !active.isConnected)
    ) {
      heading.current?.focus()
    }
    count.current = now
  }, [products?.length])

  if (list.error && !products) {
    return (
      <ErrorState
        title="Couldn't load your wishlist"
        error={list.error}
        onRetry={list.reload}
      />
    )
  }
  if (!products) return <ProductGridSkeleton />

  return (
    <section aria-labelledby="wishlist-heading">
      <h2
        id="wishlist-heading"
        ref={heading}
        tabIndex={-1}
        className="mb-4 text-base font-medium outline-none"
      >
        Wishlist
        {products.length > 0 && (
          <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">
            <span className="sr-only">, </span>
            {products.length}
          </span>
        )}
      </h2>
      {products.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="Your wishlist is empty"
          description="Tap the heart on a piece to save it here."
          action={
            <a
              href="/shop"
              onClick={onLinkClick}
              className={buttonVariants({ size: "lg" })}
            >
              Browse the shop
            </a>
          }
        />
      ) : (
        <ul
          aria-label="Saved products"
          className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 xl:grid-cols-4"
        >
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </ul>
      )}
    </section>
  )
}
