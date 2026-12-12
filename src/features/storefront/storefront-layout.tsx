import { useState, type ReactNode } from "react"
import { Menu, Search, ShoppingBag } from "lucide-react"

import { ThemeMenu } from "@/components/app-shell"
import { LiveRegion } from "@/components/live-region"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { SHOP_FACTS, SECTION_LINKS } from "@/features/storefront/data"
import { APP_NAME } from "@/lib/app"
import { FADE } from "@/lib/motion"
import { onLinkClick, usePath, useRoute } from "@/lib/route"
import { useRouteFocus } from "@/lib/route-focus"
import { cn } from "@/lib/utils"

// The shop front's frame: an announcement bar, a sticky header with the
// sections, search, theme and cart, and a footer with the shop's policies.
// Everything shown here comes from the owner's decisions (data.ts); nothing
// is invented. No logo yet, so the name is a plain wordmark ({{LOGO}}).

function Wordmark({ className }: { className?: string }) {
  return (
    <a
      href="/"
      onClick={onLinkClick}
      className={cn(
        "rounded-md text-base font-medium tracking-[0.22em] outline-none focus-visible:ring-3 focus-visible:ring-ring",
        className
      )}
    >
      {APP_NAME}
    </a>
  )
}

function AnnouncementBar() {
  return (
    <div className="bg-primary text-primary-foreground dark:bg-secondary dark:text-secondary-foreground">
      <p className="mx-auto max-w-260 px-4 py-2 text-center text-meta sm:px-6">
        {SHOP_FACTS.announcement}
      </p>
    </div>
  )
}

// "Shop" everywhere; the home page's own sections only on the home page,
// where their anchors exist.
function useNavLinks() {
  const onHome = useRoute().name === "home"
  return [
    { href: "/shop", label: "Shop", spa: true },
    ...(onHome
      ? SECTION_LINKS.map(({ id, label }) => ({
          href: `#${id}`,
          label,
          spa: false,
        }))
      : []),
  ]
}

function MobileMenu() {
  const [open, setOpen] = useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Open menu"
            className="-ml-2 size-11 md:hidden"
          >
            <Menu aria-hidden="true" />
          </Button>
        }
      />
      <SheetContent side="left" className="w-[min(18rem,85vw)] gap-0 p-0">
        <SheetHeader className="px-4 py-4">
          <SheetTitle className="tracking-[0.22em]">{APP_NAME}</SheetTitle>
          <SheetDescription className="sr-only">Sections</SheetDescription>
        </SheetHeader>
        <nav aria-label="Main" className="px-2 pb-4">
          <ul className="flex flex-col gap-0.5">
            {useNavLinks().map(({ href, label, spa }) => (
              <li key={href}>
                <a
                  href={href}
                  onClick={(event) => {
                    if (spa) onLinkClick(event)
                    setOpen(false)
                  }}
                  className="flex h-11 items-center rounded-lg px-3 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </SheetContent>
    </Sheet>
  )
}

function SearchSheet() {
  return (
    <Sheet>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Search"
            className="size-11 md:size-9"
          >
            <Search aria-hidden="true" />
          </Button>
        }
      />
      <SheetContent side="top" className="gap-0">
        <SheetHeader>
          <SheetTitle>Search</SheetTitle>
          <SheetDescription>
            Search by product or category. Results appear once the catalogue is
            added.
          </SheetDescription>
        </SheetHeader>
        <form
          role="search"
          onSubmit={(event) => event.preventDefault()}
          className="mx-auto w-full max-w-xl px-4 pb-6"
        >
          <label htmlFor="shop-search" className="sr-only">
            Search the shop
          </label>
          <Input
            id="shop-search"
            type="search"
            placeholder="Search earrings, necklaces, ringsâ€¦"
            autoComplete="off"
          />
        </form>
      </SheetContent>
    </Sheet>
  )
}

function CartSheet() {
  return (
    <Sheet>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Cart, 0 items"
            className="size-11 md:size-9"
          >
            <ShoppingBag aria-hidden="true" />
          </Button>
        }
      />
      <SheetContent side="right" className="w-[min(24rem,100vw)] gap-0">
        <SheetHeader>
          <SheetTitle>Your cart</SheetTitle>
          <SheetDescription className="sr-only">
            The items you are about to order.
          </SheetDescription>
        </SheetHeader>
        <div className="px-4 py-8 text-center">
          <p className="text-sm font-medium">Your cart is empty</p>
          <p className="mt-1 text-meta text-muted-foreground">
            {SHOP_FACTS.delivery}
          </p>
        </div>
      </SheetContent>
    </Sheet>
  )
}

function Header() {
  return (
    <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-260 items-center gap-2 px-4 sm:px-6">
        <MobileMenu />
        <Wordmark />
        <nav aria-label="Main" className="ml-8 hidden md:block">
          <ul className="flex items-center gap-1">
            {useNavLinks().map(({ href, label, spa }) => (
              <li key={href}>
                <a
                  href={href}
                  onClick={spa ? onLinkClick : undefined}
                  className="flex h-9 items-center rounded-lg px-3 text-sm text-muted-foreground transition-colors duration-150 outline-none hover:bg-hover hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring motion-reduce:transition-none"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <SearchSheet />
          <ThemeMenu className="size-11 md:size-9" />
          <CartSheet />
        </div>
      </div>
    </header>
  )
}

function Footer() {
  return (
    <footer className="border-t bg-card">
      <div className="mx-auto grid max-w-260 gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.2fr_repeat(3,1fr)]">
        <div>
          <Wordmark />
          <p className="mt-3 max-w-xs text-meta text-muted-foreground">
            Jewellery and accessories, delivered in Kathmandu Valley.
          </p>
        </div>
        {SHOP_FACTS.policies.map(({ title, lines }) => (
          <div key={title}>
            <h2 className="text-sm font-medium">{title}</h2>
            <ul className="mt-2 flex flex-col gap-1.5 text-meta text-muted-foreground">
              {lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t">
        <p className="mx-auto max-w-260 px-4 py-4 text-meta text-muted-foreground sm:px-6">
          Â© {new Date().getFullYear()} {APP_NAME}
        </p>
      </div>
    </footer>
  )
}

export function StorefrontLayout({ children }: { children: ReactNode }) {
  const path = usePath()
  useRouteFocus(path)
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:ring-3 focus:ring-ring"
      >
        Skip to content
      </a>
      <AnnouncementBar />
      <Header />
      <main
        id="main"
        tabIndex={-1}
        className="min-w-0 flex-1 overflow-x-clip outline-none"
      >
        <div key={path} className={FADE}>
          {children}
        </div>
      </main>
      <Footer />
      <LiveRegion />
    </div>
  )
}
