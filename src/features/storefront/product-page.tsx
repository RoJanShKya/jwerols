import { Fragment, useState } from "react"
import { ShoppingBag } from "lucide-react"
import {
  POLICY,
  type ProductCard as ProductCardData,
  type ProductDetail,
} from "@shared/api"

import { ErrorState, NotFoundPage } from "@/components/states"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { WishlistButton } from "@/features/account/wishlist-button"
import { SHOP_FACTS } from "@/features/storefront/data"
import { ImagePlaceholder } from "@/features/storefront/image-placeholder"
import { ProductCard } from "@/features/storefront/product-card"
import { PROMISE_ICONS } from "@/features/storefront/promise-icons"
import { isStatus } from "@/lib/api"
import { addToCart, openCart } from "@/lib/cart"
import { formatNpr, shopPath } from "@/lib/catalogue"
import { keyed } from "@/lib/keyed"
import { notify } from "@/lib/notify"
import { useResource } from "@/lib/resource"
import { onLinkClick, useDocumentTitle, usePath } from "@/lib/route"
import { cn } from "@/lib/utils"

// One product: photos, price, what's known about it, and the shop's delivery,
// returns and warranty rules as they apply to it. Everything shown comes from
// the API or from the owner's decisions (data.ts, POLICY); nothing is guessed.
// Add to cart puts it in the browser's cart (src/lib/cart.ts). There is no
// checkout yet, and the cart panel says so.

function Gallery({ images }: { images: ProductDetail["images"] }) {
  const [selected, setSelected] = useState(0)
  const current = images[selected] ?? images[0]
  if (!current) return <ImagePlaceholder className="rounded-2xl" />
  return (
    <div>
      <img
        src={current.url}
        alt={current.alt}
        className="aspect-[4/5] w-full rounded-2xl bg-muted object-cover"
      />
      {images.length > 1 && (
        <ul aria-label="Photos" className="mt-3 flex flex-wrap gap-2">
          {images.map((image, index) => (
            <li key={image.id}>
              <button
                type="button"
                aria-label={`Show photo ${index + 1} of ${images.length}`}
                aria-current={index === selected ? "true" : undefined}
                onClick={() => setSelected(index)}
                className={cn(
                  "block size-16 overflow-hidden rounded-lg border-2 bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring",
                  index === selected
                    ? "border-primary"
                    : "border-transparent opacity-70 hover:opacity-100"
                )}
              >
                <img
                  src={image.url}
                  alt=""
                  className="size-full object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Price({ product }: { product: ProductDetail }) {
  const { price, salePrice } = product
  if (salePrice === null) {
    return (
      <p className="text-2xl font-medium tabular-nums">{formatNpr(price)}</p>
    )
  }
  const saved = price - salePrice
  return (
    <div>
      <p className="flex flex-wrap items-baseline gap-x-3 tabular-nums">
        <span className="text-2xl font-medium">
          <span className="sr-only">Discounted price </span>
          {formatNpr(salePrice)}
        </span>
        <s className="text-muted-foreground">
          <span className="sr-only">Was </span>
          {formatNpr(price)}
        </s>
      </p>
      <p className="mt-1 text-meta text-muted-foreground tabular-nums">
        You save {formatNpr(saved)} ({Math.round((saved * 100) / price)}%)
      </p>
    </div>
  )
}

function Availability({ product }: { product: ProductDetail }) {
  if (!product.inStock) return <Badge variant="secondary">Sold out</Badge>
  return (
    <p className="text-sm">
      In stock
      {product.lowStock !== null && (
        <span className="text-muted-foreground">
          {" "}
          · Only {product.lowStock} left
        </span>
      )}
    </p>
  )
}

// Delivery, returns and warranty as they apply to this product.
function Policies({ product }: { product: ProductDetail }) {
  const paid = product.salePrice ?? product.price
  // A product is also covered by a rule on its parent section.
  const sections: string[] = [product.category.slug]
  if (product.category.parent) sections.push(product.category.parent.slug)
  const returnable = !sections.some((slug) =>
    (POLICY.nonReturnableCategories as readonly string[]).includes(slug)
  )
  const rows = [
    {
      icon: "delivery",
      title: "Delivery",
      text: `${SHOP_FACTS.delivery} Cash on delivery inside the valley.`,
    },
    {
      icon: "returns",
      title: "Returns",
      text: returnable
        ? `You can return it within ${POLICY.returnDays} days after delivery. We pay return shipping only for manufacturing defects.`
        : `${product.category.name} cannot be returned.`,
    },
    {
      icon: "warranty",
      title: "Warranty",
      text:
        paid > POLICY.warrantyOverNpr
          ? "1 year from purchase. It covers breakage and manufacturing faults. Claim by messaging us on social media."
          : `Items of ${formatNpr(POLICY.warrantyOverNpr)} or less don't come with the 1-year warranty.`,
    },
  ] as const
  return (
    <ul className="divide-y rounded-xl border">
      {rows.map(({ icon, title, text }) => {
        const Icon = PROMISE_ICONS[icon]
        return (
          <li key={title} className="flex items-start gap-3 p-4">
            <Icon
              className="mt-0.5 size-5 shrink-0 text-primary-ink"
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-medium">{title}</p>
              <p className="text-meta text-muted-foreground">{text}</p>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function Details({ product }: { product: ProductDetail }) {
  const rows = [
    ["Material", product.material],
    ["Colour", product.color],
    ["Size", product.size],
    ["Product code", product.sku],
  ].filter((row): row is [string, string] => Boolean(row[1]))
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function Crumbs({ product }: { product: ProductDetail }) {
  const { category } = product
  const trail = [
    { name: "Shop", href: shopPath(null) },
    // A hidden category has no page to link to.
    ...(category.hidden
      ? []
      : [
          ...(category.parent
            ? [{ name: category.parent.name, href: shopPath(category.parent.slug) }]
            : []),
          { name: category.name, href: shopPath(category.slug) },
        ]),
  ]
  return (
    <Breadcrumb>
      <BreadcrumbList>
        {trail.map(({ name, href }, index) => (
          <Fragment key={href}>
            <BreadcrumbItem>
              <BreadcrumbLink
                render={
                  <a href={href} onClick={onLinkClick}>
                    {name}
                  </a>
                }
                className="inline-flex min-h-11 items-center rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring md:min-h-6"
              />
            </BreadcrumbItem>
            <BreadcrumbSeparator
              className={index === trail.length - 1 ? "max-md:hidden" : ""}
            />
          </Fragment>
        ))}
        {/* On a phone the heading right below says the same thing. */}
        <BreadcrumbItem className="max-md:hidden">
          <BreadcrumbPage>{product.name}</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  )
}

function ProductSkeleton() {
  return (
    <div aria-busy="true" className="grid gap-8 lg:grid-cols-2 lg:gap-14">
      <h1 className="sr-only">Product</h1>
      <Skeleton className="aspect-[4/5] w-full rounded-2xl" />
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-6 w-1/4" />
        <Skeleton className="h-24 w-full" />
      </div>
    </div>
  )
}

// The fields a product list shows, taken from the full product.
function asCard(product: ProductDetail): ProductCardData {
  const photo = product.images[0]
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    price: product.price,
    salePrice: product.salePrice,
    imageUrl: photo?.url ?? null,
    imageAlt: photo?.alt ?? "",
    inStock: product.inStock,
    categorySlug: product.category.slug,
  }
}

function AddToCart({ product }: { product: ProductDetail }) {
  const path = usePath()
  if (!product.inStock) return null
  return (
    <Button
      size="lg"
      className="min-h-11 w-full sm:w-fit sm:min-w-56"
      onClick={() => {
        const result = addToCart(asCard(product), product.lowStock)
        if (result === "limit") {
          notify("That's the most you can add", {
            description: product.name,
            type: "info",
          })
        }
        openCart(path)
      }}
    >
      <ShoppingBag data-icon="inline-start" aria-hidden="true" />
      Add to cart
    </Button>
  )
}

function ProductBody({ product }: { product: ProductDetail }) {
  const paragraphs = keyed(
    product.description
      .split(/\n{2,}/)
      .map((text) => text.trim())
      .filter(Boolean),
    (text) => text
  )
  return (
    <>
      <Crumbs product={product} />
      <div className="mt-6 grid gap-8 lg:grid-cols-2 lg:gap-14">
        {/* Re-created for another product, so photo 3 of the last one isn't
            still selected. */}
        <Gallery key={product.id} images={product.images} />

        <div className="flex flex-col gap-6 lg:sticky lg:top-24 lg:self-start">
          <div className="flex flex-col gap-3">
            <h1 className="text-3xl font-medium tracking-[-0.02em] text-balance">
              {product.name}
            </h1>
            <Price product={product} />
            <Availability product={product} />
          </div>

          <WishlistButton
            labelled
            product={asCard(product)}
            className="w-full sm:w-fit"
          />

          <AddToCart product={product} />

          <Details product={product} />
          <Policies product={product} />
        </div>
      </div>

      {paragraphs.length > 0 && (
        <section aria-labelledby="about-product" className="mt-12 max-w-2xl">
          <h2
            id="about-product"
            className="text-xl font-medium tracking-[-0.01em]"
          >
            About this piece
          </h2>
          <div className="mt-3 flex flex-col gap-3 text-reading text-muted-foreground">
            {paragraphs.map(({ key, item }) => (
              <p key={key}>{item}</p>
            ))}
          </div>
        </section>
      )}

      {product.related.length > 0 && (
        <section aria-labelledby="related" className="mt-14">
          <h2 id="related" className="text-xl font-medium tracking-[-0.01em]">
            More in {product.category.name}
          </h2>
          <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4">
            {product.related.map((other) => (
              <ProductCard key={other.id} product={other} />
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

export function ProductPage({ slug }: { slug: string }) {
  const { data, error, reload } = useResource<ProductDetail>(
    `/api/products/${slug}`
  )
  const missing = isStatus(error, 404)
  useDocumentTitle(missing ? "Product not found" : (data?.name ?? "Product"))

  if (missing) {
    return (
      <NotFoundPage
        title="Product not found"
        description="It may have been removed, or the link is mistyped."
        back={{ label: "See the whole shop", href: "/shop" }}
      />
    )
  }
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10">
      {data ? (
        <ProductBody product={data} />
      ) : error ? (
        <>
          <h1 className="sr-only">Product</h1>
          <ErrorState
            title="Couldn't load this product"
            error={error}
            onRetry={reload}
          />
        </>
      ) : (
        <ProductSkeleton />
      )}
    </div>
  )
}
