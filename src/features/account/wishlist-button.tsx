import { Heart } from "lucide-react"
import type { ProductCard, WishlistResponse } from "@shared/api"

import { Button } from "@/components/ui/button"
import { useAuth } from "@/lib/auth"
import { useResource } from "@/lib/resource"
import { navigate, usePath, useSearch } from "@/lib/route"
import { cn } from "@/lib/utils"
import { setSaved, WISHLIST } from "@/lib/wishlist"

// The heart on a product: save it to, or remove it from, the wishlist.
// Signed out, it takes the person to log in and back to this page.
// The saved state is the heart filled, never colour alone, and it is brand
// ink rather than red (red is only for destructive actions).
//
// By default an icon button for a photo's corner. With `labelled` it is a
// regular button whose words say the state ("Save to wishlist" / "Saved to
// wishlist"), for the product page.
export function WishlistButton({
  product,
  labelled = false,
  className,
}: {
  product: ProductCard
  labelled?: boolean
  className?: string
}) {
  const { user, ready } = useAuth()
  // One list for every heart on the page: read it, don't refetch it for each.
  const list = useResource<WishlistResponse>(user ? WISHLIST : null, {
    revalidate: false,
  })
  const path = usePath()
  const search = useSearch()
  const saved = Boolean(
    list.data?.products.some((item) => item.id === product.id)
  )

  function toggle() {
    if (!ready) return
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(path + search)}`)
      return
    }
    // If the list hasn't arrived yet, setSaved waits for it.
    void setSaved(product, !saved)
  }

  const heart = (
    <Heart
      aria-hidden="true"
      className={cn(
        "transition-colors duration-150 motion-reduce:transition-none",
        saved && "fill-current"
      )}
    />
  )

  if (labelled) {
    return (
      <Button
        type="button"
        variant="outline"
        size="lg"
        onClick={toggle}
        className={cn(saved && "text-primary-ink", className)}
      >
        {heart}
        {saved ? "Saved to wishlist" : "Save to wishlist"}
      </Button>
    )
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-pressed={saved}
      aria-label={`Save ${product.name} to wishlist`}
      onClick={toggle}
      className={cn(
        "size-11 bg-background md:size-9",
        saved && "text-primary-ink",
        className
      )}
    >
      {heart}
    </Button>
  )
}
