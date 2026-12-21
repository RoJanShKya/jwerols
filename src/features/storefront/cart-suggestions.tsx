import type { ProductListResponse } from "@shared/api"
import { ShoppingBag } from "lucide-react"

import { ListCard, ListRow, SectionLabel } from "@/components/page"
import { Delayed, EmptyState } from "@/components/states"
import { buttonVariants } from "@/components/ui/button-variants"
import { Skeleton } from "@/components/ui/skeleton"
import { CATEGORIES } from "@/features/storefront/data"
import { ImagePlaceholder } from "@/features/storefront/image-placeholder"
import { formatNpr } from "@/lib/catalogue"
import { onLinkClick } from "@/lib/route"
import { useResource } from "@/lib/resource"
import { cn } from "@/lib/utils"

// What the cart sheet shows while it is empty: a short, honest message and
// a few real places to go next. Best sellers when the shop has them (with
// their photos), otherwise the categories. Nothing is invented.

const COUNT = 4
const THUMB = "w-11 shrink-0 rounded-lg"

function Thumb({ src }: { src: string | null }) {
  return src ? (
    <img
      src={src}
      alt=""
      loading="lazy"
      className={cn(THUMB, "aspect-[4/5] bg-muted object-cover")}
    />
  ) : (
    <ImagePlaceholder className={cn(THUMB, "[&_svg]:size-4")} />
  )
}

function SuggestionSkeleton() {
  return (
    <Delayed>
      <div className="divide-y overflow-hidden rounded-xl border bg-card shadow-card">
        {Array.from({ length: COUNT }, (_, index) => (
          <div
            key={index}
            className="flex min-h-14 items-center gap-3 px-4 py-2.5"
          >
            <Skeleton className="aspect-[4/5] w-11 rounded-lg" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-3.5 w-3/5" />
              <Skeleton className="h-3 w-1/4" />
            </div>
          </div>
        ))}
      </div>
    </Delayed>
  )
}

function Categories() {
  return (
    <>
      <SectionLabel>Shop by category</SectionLabel>
      <ListCard label="Categories">
        {CATEGORIES.slice(0, COUNT).map((category) => (
          <ListRow
            key={category.slug}
            href={`/shop/${category.slug}`}
            title={category.name}
            leading={
              <ImagePlaceholder className={cn(THUMB, "[&_svg]:size-4")} />
            }
          />
        ))}
      </ListCard>
    </>
  )
}

function BestSellers() {
  const { data, error, loading } = useResource<ProductListResponse>(
    `/api/products?collection=bestseller&pageSize=${COUNT}`
  )

  if (loading) {
    return (
      <>
        <SectionLabel>Best sellers</SectionLabel>
        <SuggestionSkeleton />
      </>
    )
  }
  const products = data?.products ?? []
  if (error || products.length === 0) return <Categories />

  return (
    <>
      <SectionLabel>Best sellers</SectionLabel>
      <ListCard label="Best sellers">
        {products.map((product) => (
          <ListRow
            key={product.id}
            href={`/product/${product.slug}`}
            title={product.name}
            leading={<Thumb src={product.imageUrl} />}
            meta={[
              !product.inStock
                ? "Sold out"
                : product.salePrice !== null
                  ? `${formatNpr(product.salePrice)} (was ${formatNpr(product.price)})`
                  : formatNpr(product.price),
            ]}
          />
        ))}
      </ListCard>
    </>
  )
}

export function CartSuggestions() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
      <EmptyState
        icon={ShoppingBag}
        title="Your cart is empty"
        description="Online ordering isn't open yet. Browse the shop and save pieces to your wishlist."
        className="py-6"
        action={
          <a
            href="/shop"
            onClick={onLinkClick}
            className={buttonVariants({ className: "min-h-11 md:min-h-9" })}
          >
            Browse the shop
          </a>
        }
      />
      <BestSellers />
    </div>
  )
}
