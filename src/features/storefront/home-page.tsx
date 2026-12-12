import { ShieldCheck, Truck, Undo2, type LucideIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  CATEGORIES,
  PLACEHOLDER_PRODUCTS,
  PROMISES,
} from "@/features/storefront/data"
import { ImagePlaceholder } from "@/features/storefront/image-placeholder"
import { APP_NAME } from "@/lib/app"
import { onLinkClick, useDocumentTitle } from "@/lib/route"

// The shop's home page: hero, trust strip, categories, two product rows and a
// short note about the shop. Products and category tiles are placeholders
// (no links, no invented data) until the catalogue and the category pages
// exist. All images share one 4:5 portrait ratio. Policy facts come from
// data.ts so they are written once.

function Hero() {
  return (
    <section className="bg-secondary">
      <div className="mx-auto grid max-w-260 items-center gap-8 px-4 py-12 sm:px-6 md:grid-cols-2 md:py-16">
        <div>
          <h1 className="text-3xl/[1.15] font-medium tracking-[-0.02em] text-balance sm:text-4xl/[1.15]">
            Jewellery and accessories
          </h1>
          <p className="mt-4 max-w-md text-reading text-muted-foreground">
            Pieces for everyday wear, delivered in Kathmandu Valley.
          </p>
          <div className="mt-6">
            <Button size="lg" render={<a href="#categories" />}>
              Browse categories
            </Button>
          </div>
        </div>
        {/* Shown from tablet up; on phones it would push the shop below the
            fold. Replace with a real photo. */}
        <div className="mx-auto hidden w-full md:block">
          <ImagePlaceholder />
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

function ProductRow({ id, title }: { id: string; title: string }) {
  return (
    <section
      aria-labelledby={id}
      className="mx-auto max-w-260 px-4 py-10 sm:px-6"
    >
      <SectionHeading id={id}>{title}</SectionHeading>
      <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4">
        {PLACEHOLDER_PRODUCTS.map((n) => (
          <li key={n}>
            <ImagePlaceholder />
            <p className="mt-3 text-sm font-medium">Product name</p>
            <p className="text-meta text-muted-foreground">Price to be added</p>
          </li>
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
      <ProductRow id="new-arrivals" title="New arrivals" />
      <ProductRow id="bestsellers" title="Bestsellers" />
      <About />
    </>
  )
}
