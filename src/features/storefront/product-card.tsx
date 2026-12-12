import type { ProductCard as Product } from "@shared/api"

import { Badge } from "@/components/ui/badge"
import { ImagePlaceholder } from "@/features/storefront/image-placeholder"
import { formatNpr } from "@/lib/catalogue"

// One product in a list: photo (4:5), name and price. The sale price is
// shown with the original struck through. It doesn't link anywhere yet: the
// product page is the next task.
export function ProductCard({ product }: { product: Product }) {
  const onSale = product.salePrice !== null
  return (
    <li>
      <div className="relative">
        {product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={product.imageAlt}
            loading="lazy"
            className="aspect-[4/5] w-full rounded-xl bg-muted object-cover"
          />
        ) : (
          <ImagePlaceholder />
        )}
        {!product.inStock && (
          <Badge variant="secondary" className="absolute top-2 left-2">
            Sold out
          </Badge>
        )}
      </div>
      <p className="mt-3 text-sm font-medium">{product.name}</p>
      <p className="text-meta text-muted-foreground tabular-nums">
        {onSale ? (
          <>
            <span className="sr-only">Sale price </span>
            <span className="text-foreground">
              {formatNpr(product.salePrice!)}
            </span>{" "}
            <span className="sr-only">, was </span>
            <s>{formatNpr(product.price)}</s>
          </>
        ) : (
          formatNpr(product.price)
        )}
      </p>
    </li>
  )
}
