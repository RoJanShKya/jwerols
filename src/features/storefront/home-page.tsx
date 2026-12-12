import { ShieldCheck, Truck, Undo2, type LucideIcon } from "lucide-react"
import type { ProductListResponse } from "@shared/api"

import { Button } from "@/components/ui/button"
import { CATEGORIES, PROMISES } from "@/features/storefront/data"
import { HeroVideo } from "@/features/storefront/hero-video"
import { ImagePlaceholder } from "@/features/storefront/image-placeholder"
import { ProductCard } from "@/features/storefront/product-card"
import { APP_NAME } from "@/lib/app"
import { useResource } from "@/lib/resource"
import { onLinkClick, useDocumentTitle } from "@/lib/route"

// The shop's home page: hero, trust strip, categories, two product rows and a
// short note about the shop. Category tiles use neutral placeholders until
// there are photos; the product rows show real products from the API and
// stay hidden while there are none. All images share one 4:5 portrait ratio.
// Policy facts come from data.ts so they are written once.

function Hero() {
  return (
    <section className="relative isolate overflow-hidden bg-scrim text-on-scrim">
      <HeroVideo src="/media/hero.mp4" poster="/media/hero-poster.jpg" />
      {/* Keeps the text readable over any frame of the video. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-linear-to-r from-scrim/80 via-scrim/50 to-scrim/10 max-md:bg-linear-to-t max-md:from-scrim/85 max-md:via-scrim/50 max-md:to-scrim/20"
      />
      <div className="relative mx-auto flex min-h-[26rem] max-w-260 flex-col justify-end px-4 py-12 sm:px-6 md:min-h-[34rem] md:justify-center md:py-16">
        <h1 className="max-w-xl text-3xl/[1.15] font-medium tracking-[-0.02em] text-balance sm:text-4xl/[1.15]">
          Jewellery and accessories
        </h1>
        <p className="mt-4 max-w-md text-reading text-on-scrim/85">
          Pieces for everyday wear, delivered in Kathmandu Valley.
        </p>
        <div className="mt-6">
          <Button
            size="lg"
            className="bg-on-scrim text-scrim hover:bg-on-scrim/90"
            render={<a href="#categories" />}
          >
            Browse categories
          </Button>
        </div>
      </div>
    </section>
  )
}

const PROMISE_ICONS: Record<(typeof PROMISES)[number]["icon"], LucideIcon> = {
  delivery: Truck,
  returns: Undo2,
  warranty: ShieldCheck,
}

function TrustStrip() {
  return (
    <section aria-label="Shop promises" className="border-b">
      <ul className="mx-auto grid max-w-260 gap-4 px-4 py-6 sm:grid-cols-3 sm:px-6">
        {PROMISES.map(({ icon, title, text }) => {
          const Icon = PROMISE_ICONS[icon]
          return (
            <li key={title} className="flex items-start gap-3">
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
    </section>
  )
}

function SectionHeading({ id, children }: { id: string; children: string }) {
  return (
    <h2 id={id} className="scroll-mt-20 text-xl font-medium tracking-[-0.01em]">
      {children}
    </h2>
  )
}

function Categories() {
  return (
    <section
      aria-labelledby="categories"
      className="mx-auto max-w-260 px-4 py-12 sm:px-6"
    >
      <SectionHeading id="categories">Shop by category</SectionHeading>
      <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {CATEGORIES.map(({ name, slug }) => (
          <li key={slug}>
            <a
              href={`/shop/${slug}`}
              onClick={onLinkClick}
              className="group block rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring"
            >
              <ImagePlaceholder className="transition-colors duration-150 group-hover:bg-secondary motion-reduce:transition-none" />
              <span className="mt-2 block text-center text-sm font-medium">
                {name}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

// Real products from the API. A row with nothing to show (no products yet,
// or the request failed) is left out rather than filled with placeholders.
function ProductRow({
  id,
  title,
  query,
}: {
  id: string
  title: string
  query: string
}) {
  const { data } = useResource<ProductListResponse>(`/api/products?${query}`)
  if (!data || data.products.length === 0) return null
  return (
    <section
      aria-labelledby={id}
      className="mx-auto max-w-260 px-4 py-10 sm:px-6"
    >
      <SectionHeading id={id}>{title}</SectionHeading>
      <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4">
        {data.products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </ul>
    </section>
  )
}

function About() {
  return (
    <section id="about" aria-labelledby="about-title" className="bg-secondary">
      <div className="mx-auto max-w-3xl scroll-mt-20 px-4 py-14 text-center sm:px-6">
        <h2 id="about-title" className="text-xl font-medium tracking-[-0.01em]">
          About {APP_NAME}
        </h2>
        <p className="mt-3 text-reading text-muted-foreground">
          {APP_NAME} sells jewellery and everyday accessories. Delivery, returns
          and warranty details are at the bottom of every page.
        </p>
      </div>
    </section>
  )
}

export function HomePage() {
  useDocumentTitle(null)
  return (
    <>
      <Hero />
      <TrustStrip />
      <Categories />
      <ProductRow
        id="new-arrivals"
        title="New arrivals"
        query="sort=newest&pageSize=4"
      />
      <ProductRow
        id="bestsellers"
        title="Bestsellers"
        query="collection=bestseller&pageSize=4"
      />
      <About />
    </>
  )
}
