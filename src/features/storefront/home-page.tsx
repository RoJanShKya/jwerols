import type { ProductListResponse } from "@shared/api"

import { Button } from "@/components/ui/button"
import { CATEGORIES, PROMISES } from "@/features/storefront/data"
import { HeroVideo } from "@/features/storefront/hero-video"
import { ImagePlaceholder } from "@/features/storefront/image-placeholder"
import { ProductCard } from "@/features/storefront/product-card"
import { PROMISE_ICONS } from "@/features/storefront/promise-icons"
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
      <div className="absolute inset-0">
        <HeroVideo src="/media/hero.mp4" poster="/media/hero-poster.jpg" />
      </div>
      {/* Black fading left to right: darkest behind the text, clear on the
          right so the video still shows. Keeps the text readable over any
          frame. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-linear-to-r from-scrim via-scrim/85 to-scrim/25 max-md:via-scrim/90 max-md:to-scrim/75"
      />
      <div className="relative mx-auto flex min-h-[max(26rem,calc(100svh-5.75rem))] max-w-7xl flex-col justify-end px-4 pt-12 pb-14 sm:px-6 md:justify-center md:pt-16 md:pb-28 lg:px-10">
        {/* One group (proximity): heading, sentence and button share a left
            edge with the logo above. On desktop the group sits slightly above
            the middle, where the eye rests first; on phones it sits low, near
            the thumb. */}
        <div className="max-w-xl">
          <h1 className="text-4xl/[1.05] font-semibold tracking-[-0.03em] text-balance sm:text-5xl/[1.05] lg:text-6xl/[1.05]">
            Jewellery and accessories
          </h1>
          <p className="mt-5 max-w-sm text-base/7 font-normal text-on-scrim/90 sm:text-lg/8">
            Pieces for everyday wear, delivered in Kathmandu Valley.
          </p>
          <div className="mt-8">
            {/* Solid white at rest; on hover it flips to a clear outline, the
              strongest value contrast on a dark photo. */}
            <Button
              size="lg"
              className="border border-transparent bg-on-scrim text-scrim transition-colors duration-200 hover:border-on-scrim hover:bg-scrim/40 hover:text-on-scrim motion-reduce:transition-none max-sm:h-12"
              render={<a href="#categories" />}
            >
              Browse categories
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}

function TrustStrip() {
  return (
    <section aria-label="Shop promises" className="border-b bg-secondary/60">
      <ul className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:grid-cols-3 sm:gap-4 sm:px-6 lg:px-10">
        {PROMISES.map(({ icon, title, text }) => {
          const Icon = PROMISE_ICONS[icon]
          return (
            <li
              key={title}
              className="flex items-start gap-3 sm:justify-center"
            >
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
    // tabIndex -1 lets a jump link (Browse categories) put keyboard focus on the
    // section it scrolls to, so the next Tab continues from there.
    <h2
      id={id}
      tabIndex={-1}
      className="scroll-mt-20 text-xl font-medium tracking-[-0.01em] outline-none"
    >
      {children}
    </h2>
  )
}

function Categories() {
  return (
    <section
      aria-labelledby="categories"
      className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-10"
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
      className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-10"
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
