import { useCallback, useEffect, useRef, useState } from "react"
import type { ProductListResponse } from "@shared/api"

import { buttonVariants } from "@/components/ui/button-variants"
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  useCarousel,
  type CarouselApi,
} from "@/components/ui/carousel"
import { ImagePlaceholder } from "@/features/storefront/image-placeholder"
import { Gem } from "lucide-react"
import { cn } from "@/lib/utils"
import { CATEGORIES, PROMISES } from "@/features/storefront/data"
import { HeroVideo } from "@/features/storefront/hero-video"
import {
  ProductCard,
  ProductCardLink,
} from "@/features/storefront/product-card"
import { PROMISE_ICONS } from "@/features/storefront/promise-icons"
import { APP_NAME } from "@/lib/app"
import { usePrefersReducedMotion } from "@/lib/motion"
import { useSeen } from "@/lib/seen"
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
            <a
              href="#categories"
              className={cn(
                buttonVariants({ size: "lg" }),
                "border border-transparent bg-on-scrim text-scrim transition-colors duration-200 hover:border-on-scrim hover:bg-scrim/40 hover:text-on-scrim motion-reduce:transition-none max-sm:h-12"
              )}
            >
              Browse categories
            </a>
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

// The heading stays for screen readers and for the "Browse categories" jump
// link; the tiles say what the section is.
function Categories() {
  return (
    <section
      aria-labelledby="categories"
      className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-10"
    >
      <h2
        id="categories"
        tabIndex={-1}
        className="sr-only scroll-mt-20 outline-none"
      >
        Shop by category
      </h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
        {CATEGORIES.map(({ name, slug }) => (
          <li key={slug}>
            <CategoryTile name={name} slug={slug} />
          </li>
        ))}
      </ul>
    </section>
  )
}

// A plain photo tile with the name in the corner, underlined on hover. Photos
// go in the slot below (an <img> with absolute inset-0 object-cover); put a
// bottom scrim behind the name when they arrive so it reads on any picture.
function CategoryTile({ name, slug }: { name: string; slug: string }) {
  return (
    <a
      href={`/shop/${slug}`}
      onClick={onLinkClick}
      className="group relative isolate block aspect-[4/5] overflow-hidden rounded-lg bg-secondary outline-none focus-visible:ring-3 focus-visible:ring-ring"
    >
      <Gem
        aria-hidden="true"
        className="absolute top-1/2 left-1/2 size-8 -translate-x-1/2 -translate-y-1/2 stroke-[1.25] text-subtle-foreground/50"
      />
      <span className="absolute bottom-3 left-3 text-sm font-semibold group-hover:underline group-hover:underline-offset-4 sm:text-base">
        {name}
      </span>
    </a>
  )
}

const BEST_SELLER_COUNT = 8
// Blank photo spots shown until there are real products.
const PLACEHOLDER_COUNT = 8
// How long each card stays before the row moves on, and how long the first
// move waits once the row is on screen.
const AUTOPLAY_MS = 1500
const FIRST_MOVE_MS = 700

// Best sellers in a row you scroll sideways: drag or swipe, use the arrows on
// a wide screen, or the left and right arrow keys. Until real products exist
// it shows plain photo spots (hidden from screen readers), with no text bars,
// so it never looks like something is still loading.
function BestSellers() {
  const { data } = useResource<ProductListResponse>(
    `/api/products?collection=bestseller&pageSize=${BEST_SELLER_COUNT}`
  )
  const products = data?.products ?? []
  // The cards slide in one after another the first time the row is seen.
  // Until then they wait invisible (only when motion is allowed).
  const section = useRef<HTMLElement>(null)
  const seen = useSeen(section)

  // The row then keeps sliding on its own, one card at a time, in a loop.
  // Pressing a card or an arrow (a click, or a touch on a phone) stops it, and
  // so does moving into it with the keyboard. It starts again the next time
  // the row scrolls into view. It never moves for anyone who asked for less
  // motion.
  const slides = products.length > 0 ? products.length : PLACEHOLDER_COUNT
  const reduced = usePrefersReducedMotion()
  const canMove = slides > 4 && !reduced
  const [stopped, setStopped] = useState(false)
  const resume = useCallback(() => setStopped(false), [])
  return (
    <section
      ref={section}
      aria-labelledby="bestsellers"
      className="mx-auto max-w-7xl px-4 pb-14 sm:px-6 lg:px-10"
    >
      <div className="flex items-end justify-between gap-4">
        <SectionHeading id="bestsellers">Best Sellers</SectionHeading>
        <a
          href="/shop"
          onClick={onLinkClick}
          className="rounded-sm py-2 text-sm font-medium underline underline-offset-4 outline-none hover:text-primary-ink focus-visible:ring-3 focus-visible:ring-ring"
        >
          Shop all
        </a>
      </div>
      <Carousel
        opts={
          canMove || slides > 4
            ? { align: "start", loop: true, duration: 45 }
            : { align: "start", containScroll: "trimSnaps" }
        }
        aria-label="Best selling products"
        className="mt-6"
        onPointerDownCapture={() => setStopped(true)}
        onFocusCapture={(event) => {
          if (event.target.matches(":focus-visible")) setStopped(true)
        }}
      >
        <CarouselContent className="-ml-3 sm:-ml-4">
          {products.length > 0
            ? products.map((product, index) => (
                <CarouselItem
                  key={product.id}
                  className={cn(
                    SLIDE,
                    seen
                      ? "motion-safe:animate-card-slide"
                      : "motion-safe:opacity-0"
                  )}
                  style={{ animationDelay: `${Math.min(index, 5) * 90}ms` }}
                >
                  <ProductCardLink product={product} />
                </CarouselItem>
              ))
            : Array.from({ length: PLACEHOLDER_COUNT }, (_, i) => (
                <CarouselItem
                  key={i}
                  aria-hidden="true"
                  className={cn(
                    SLIDE,
                    seen
                      ? "motion-safe:animate-card-slide"
                      : "motion-safe:opacity-0"
                  )}
                  style={{ animationDelay: `${Math.min(i, 5) * 90}ms` }}
                >
                  <ImagePlaceholder />
                </CarouselItem>
              ))}
        </CarouselContent>
        <CarouselPrevious className={ARROW + " left-2"} />
        <CarouselNext className={ARROW + " right-2"} />
        <AutoAdvance active={canMove && !stopped} onOffScreen={resume} />
      </Carousel>
    </section>
  )
}

// Moves the carousel on one card at a time: the first move soon, then each
// time the last one has settled. Returns the function that stops it.
function startAutoplay(api: NonNullable<CarouselApi>) {
  let timer = 0
  const stop = () => window.clearTimeout(timer)
  const wait = (delay: number = AUTOPLAY_MS) => {
    stop()
    timer = window.setTimeout(step, delay)
  }
  function step() {
    // A move ends with "settle", which waits again; if nothing moved (hidden
    // tab, end of the row), look again later.
    if (!document.hidden && api.canScrollNext()) api.scrollNext()
    else wait()
  }
  const afterMove = () => wait()
  api.on("pointerDown", stop)
  api.on("settle", afterMove)
  wait(FIRST_MOVE_MS)
  return () => {
    stop()
    api.off("pointerDown", stop)
    api.off("settle", afterMove)
  }
}

// Moves the row on by one card every few seconds while `active`, and only
// while it is on screen and the tab is open. Calls `onOffScreen` when the row
// leaves the screen, so a stopped row starts again on the next visit. Lives
// inside the Carousel so it can reach the carousel itself.
function AutoAdvance({
  active,
  onOffScreen,
}: {
  active: boolean
  onOffScreen: () => void
}) {
  const { api } = useCarousel()
  const [onScreen, setOnScreen] = useState(false)

  useEffect(() => {
    const root = api?.rootNode()
    if (!root) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        const visible = entry?.isIntersecting === true
        setOnScreen(visible)
        if (!visible) onOffScreen()
      },
      { threshold: 0.2 }
    )
    observer.observe(root)
    return () => observer.disconnect()
  }, [api, onOffScreen])

  useEffect(() => {
    if (!api || !active || !onScreen) return
    return startAutoplay(api)
  }, [api, active, onScreen])

  return null
}

// Every box in the row shows the hand cursor, linked or not (the blank spots
// before there are products are not links).
const SLIDE =
  "cursor-pointer pl-3 basis-[62%] sm:pl-4 sm:basis-[38%] md:basis-1/3 lg:basis-1/4"
// Round white arrows on the photos, wide screens only (a phone swipes).
const ARROW =
  "inset-y-auto top-[38%] size-10 -translate-y-1/2 border-transparent bg-background shadow-md hover:bg-background max-md:hidden disabled:pointer-events-none disabled:opacity-0"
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
      <BestSellers />
      <ProductRow
        id="new-arrivals"
        title="New arrivals"
        query="sort=newest&pageSize=4"
      />
      <About />
    </>
  )
}
