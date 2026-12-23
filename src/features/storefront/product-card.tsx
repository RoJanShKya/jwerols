import type { ProductCard as Product } from "@shared/api"

import { Badge } from "@/components/ui/badge"
import { WishlistButton } from "@/features/account/wishlist-button"
import { ImagePlaceholder } from "@/features/storefront/image-placeholder"
import { formatNpr } from "@/lib/catalogue"
import { onLinkClick } from "@/lib/route"

// One product in a list: photo (4:5), name and price, all one link to the
// product page, with the wishlist heart on the photo's corner (a button, so
// it sits beside the link, not inside it). The sale price is shown with the
// original struck through.
export function ProductCardLink({ product }: { product: Product }) {
  const salePrice = product.salePrice
  return (
    <div className="relative">
      <a
        href={`/product/${product.slug}`}
        onClick={onLinkClick}
        className="group block rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring"
      >
        <div className="relative">
          {product.imageUrl ? (
            <img
              src={product.imageUrl}
              alt={product.imageAlt}
              loading="lazy"
              className="aspect-[4/5] w-full rounded-xl bg-muted object-cover"
            />
          ) : (
            <ImagePlaceholder className="transition-colors duration-150 group-hover:bg-secondary motion-reduce:transition-none" />
          )}
          {!product.inStock && (
            <Badge variant="secondary" className="absolute top-2 left-2">
              Sold out
            </Badge>
          )}
        </div>
        <p className="mt-3 text-sm font-medium group-hover:underline group-hover:underline-offset-4">
          {product.name}
        </p>
        <p className="text-meta text-muted-foreground tabular-nums">
          {salePrice !== null ? (
            <>
              <span className="sr-only">Discounted price </span>
              <span className="text-foreground">
                {formatNpr(salePrice)}
              </span>{" "}
              <span className="sr-only">, was </span>
              <s>{formatNpr(product.price)}</s>
            </>
          ) : (
            formatNpr(product.price)
          )}
        </p>
      </a>
      <WishlistButton product={product} className="absolute top-2 right-2" />
    </div>
  )
}

export function ProductCard({ product }: { product: Product }) {
  return (
    <li>
      <ProductCardLink product={product} />
    </li>
  )
}
