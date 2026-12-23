import { useEffect, useState, type ReactNode } from "react"
import { Heart, LogOut, ShoppingBag, User, UserRound } from "lucide-react"

import { ThemeMenu } from "@/components/app-shell"
import { LiveRegion } from "@/components/live-region"
import { Button } from "@/components/ui/button"
import { buttonVariants } from "@/components/ui/button-variants"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { CartPanel, RemovedNotice } from "@/features/storefront/cart-panel"
import { CartSuggestions } from "@/features/storefront/cart-suggestions"
import { SHOP_FACTS, SECTION_LINKS } from "@/features/storefront/data"
import {
  SLIDE_ITEM,
  SlideHighlight,
  SlidingNav,
} from "@/features/storefront/sliding-nav"
import { SearchButton } from "@/features/storefront/search-button"
import { APP_NAME } from "@/lib/app"
import { signOut, useAuth } from "@/lib/auth"
import { closeCart, openCart, useCart, useCartOpenAt } from "@/lib/cart"
import { useHashScroll } from "@/lib/hash-scroll"
import { FADE } from "@/lib/motion"
import { notify, notifyError } from "@/lib/notify"
import {
  navigate,
  onLinkClick,
  usePath,
  useRoute,
  useSearch,
} from "@/lib/route"
import { useRouteFocus } from "@/lib/route-focus"
import { cn } from "@/lib/utils"

// The shop front's frame: an announcement bar, a sticky header with the
// sections, theme and cart, and a footer with the shop's policies.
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
    // A landmark of its own, so its text isn't outside every region of the page.
    <div
      role="region"
      aria-label="Announcement"
      className="bg-primary text-primary-foreground dark:bg-secondary dark:text-secondary-foreground"
    >
      <p className="mx-auto max-w-7xl px-4 py-2 text-center text-meta sm:px-6 lg:px-10">
        {SHOP_FACTS.announcement}
      </p>
    </div>
  )
}

// The same links on every page. The home page's sections jump within the
// page there; from any other page they go to the home page and scroll to the
// section (src/lib/hash-scroll.ts).
function useNavLinks() {
  const onHome = useRoute().name === "home"
  return [
    { href: "/shop", label: "Shop", spa: true },
    ...SECTION_LINKS.map(({ id, label }) =>
      onHome
        ? { href: `#${id}`, label, spa: false }
        : { href: `/#${id}`, label, spa: true }
    ),
  ]
}

// Three bars that turn into a cross while the menu is open: the outer two
// slide to the middle and tilt, and the middle one slips away to the right,
// thinning as it goes. Closing runs it backwards: the bars part first, then
// the middle one slides back in from the right.
function MenuIcon({ open }: { open: boolean }) {
  // Moves are in pixels of the 24-unit drawing, so they don't change with the
  // page's text size.
  const bar =
    "[transform-box:fill-box] transition-[translate,rotate,scale,opacity] motion-reduce:transition-none"
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <line
        x1="4"
        y1="6"
        x2="20"
        y2="6"
        className={cn(
          bar,
          "origin-center duration-300 ease-ios",
          open && "translate-y-[6px] rotate-45"
        )}
      />
      <line
        x1="4"
        y1="12"
        x2="20"
        y2="12"
        className={cn(
          bar,
          // Shrinks toward its right end while sliding right; fades a touch
          // faster than it moves so the last of it just slips out of sight.
          "origin-right [transition-duration:380ms,380ms,380ms,260ms] ease-[cubic-bezier(0.45,0,0.25,1)]",
          open ? "translate-x-[5px] scale-x-0 opacity-0" : "delay-100"
        )}
      />
      <line
        x1="4"
        y1="18"
        x2="20"
        y2="18"
        className={cn(
          bar,
          "origin-center duration-300 ease-ios",
          open && "-translate-y-[6px] -rotate-45"
        )}
      />
    </svg>
  )
}
// The phone menu. It opens from the button that was pressed (growing out of
// it, not sliding in from the side), and that button becomes a cross to
// close it. Escape, a tap outside, or choosing a link closes it too.
function MobileMenu() {
  const [open, setOpen] = useState(false)
  const links = useNavLinks()

  // The button is hidden from the tablet size up: close with it.
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 768px)")
    const close = () => wide.matches && setOpen(false)
    wide.addEventListener("change", close)
    return () => wide.removeEventListener("change", close)
  }, [])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={open ? "Close menu" : "Open menu"}
            className={cn("-ml-2 size-11 md:hidden", SLIDE_ITEM)}
          >
            <MenuIcon open={open} />
          </Button>
        }
      />
      <PopoverContent
        align="start"
        sideOffset={6}
        aria-label="Menu"
        className={cn(
          "w-[min(18rem,calc(100vw-1rem))] gap-0 p-0",
          // Grows out of the middle of the hamburger button (22px across and
          // 28px up from the menu's top-left corner) instead of popping in
          // near its final size. "!" wins over the component's own 95% / 8px.
          "origin-[22px_-28px]! duration-300 ease-ios",
          "data-[side=bottom]:slide-in-from-top-0! data-open:duration-300 data-open:zoom-in-50!",
          "data-closed:zoom-out-50!"
        )}
      >
        <nav aria-label="Main" className="p-2">
          <SlideHighlight>
            <SlidingNav
              links={links}
              onNavigate={() => setOpen(false)}
              className="flex flex-col gap-0.5"
              linkClassName="h-11"
            />
          </SlideHighlight>
        </nav>
        <div className="flex items-center justify-between border-t py-2 pr-3 pl-5 sm:hidden">
          <span className="text-sm text-muted-foreground">Theme</span>
          <ThemeMenu className="size-11" />
        </div>
      </PopoverContent>
    </Popover>
  )
}
function CartSheet() {
  // Open for one path only, so going to another page closes it.
  const path = usePath()
  const openAt = useCartOpenAt()
  const { count, lines } = useCart()
  return (
    <Sheet
      open={openAt === path}
      onOpenChange={(next) => (next ? openCart(path) : closeCart())}
    >
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}
            className={cn("relative size-11 md:size-9", SLIDE_ITEM)}
          >
            <ShoppingBag aria-hidden="true" />
            {count > 0 && (
              <span
                aria-hidden="true"
                className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[0.6875rem] leading-none font-medium text-primary-foreground tabular-nums md:top-0 md:right-0"
              >
                {count > 99 ? "99+" : count}
              </span>
            )}
          </Button>
        }
      />
      <SheetContent side="right" className="w-[min(24rem,100vw)] gap-0">
        <SheetHeader>
          <SheetTitle>Your cart</SheetTitle>
          <SheetDescription className="sr-only">
            The items you have added.
          </SheetDescription>
        </SheetHeader>
        <RemovedNotice />
        {lines.length > 0 ? <CartPanel /> : <CartSuggestions />}
      </SheetContent>
    </Sheet>
  )
}

// Same size and spacing as the theme and cart buttons beside it: 44px to tap
// on a phone, 36px with a mouse. Signed out it is a link to /login (and brings
// the person back to this page afterwards); signed in it opens a small menu.
function AccountMenu() {
  const { user, ready } = useAuth()
  const path = usePath()
  const search = useSearch()
  const size = "size-11 md:size-9"

  // Until we know, keep the button's space so nothing shifts.
  if (!ready) return <span aria-hidden="true" className={size} />

  if (!user) {
    const here = path + search
    const returnTo =
      path === "/" || path === "/login" || path === "/signup"
        ? ""
        : `?next=${encodeURIComponent(here)}`
    return (
      <a
        href={`/login${returnTo}`}
        onClick={onLinkClick}
        aria-label="Log in"
        title="Log in"
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon" }),
          size,
          SLIDE_ITEM
        )}
      >
        <User aria-hidden="true" />
      </a>
    )
  }

  async function handleSignOut() {
    try {
      await signOut()
      notify("Signed out")
    } catch (error) {
      notifyError("Couldn't sign out", error)
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Account"
            title="Account"
            className={cn(size, SLIDE_ITEM)}
          >
            <User aria-hidden="true" />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5 py-2">
            <span className="truncate text-sm font-medium text-foreground">
              {user.name}
            </span>
            <span className="truncate text-meta font-normal text-muted-foreground">
              {user.email}
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => navigate("/account")}>
          <UserRound aria-hidden="true" />
          My account
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate("/account/wishlist")}>
          <Heart aria-hidden="true" />
          Wishlist
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void handleSignOut()}>
          <LogOut aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Header() {
  const links = useNavLinks()
  return (
    <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur-xl">
      <SlideHighlight className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-4 sm:px-6 lg:px-10">
        <MobileMenu />
        {/* Tall enough to tap on a phone (44px), as the other header buttons.
            The logo is the one link that gets no highlight. */}
        <span data-slide-skip className="contents">
          <Wordmark className="inline-flex min-h-11 items-center md:min-h-0" />
        </span>
        <nav aria-label="Main" className="ml-8 hidden md:block">
          <SlidingNav
            links={links}
            className="flex items-center gap-1"
            linkClassName="h-9 text-muted-foreground"
          />
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <SearchButton />
          {/* Phones are too narrow for four buttons: theme moves into the menu. */}
          <ThemeMenu
            className={cn("size-11 max-sm:hidden md:size-9", SLIDE_ITEM)}
          />
          <AccountMenu />
          <CartSheet />
        </div>
      </SlideHighlight>
    </header>
  )
}

function Footer() {
  return (
    <footer className="border-t bg-card">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.2fr_repeat(3,1fr)] lg:px-10">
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
        <p className="mx-auto max-w-7xl px-4 py-4 text-meta text-muted-foreground sm:px-6 lg:px-10">
          © {new Date().getFullYear()} {APP_NAME}
        </p>
      </div>
    </footer>
  )
}

export function StorefrontLayout({ children }: { children: ReactNode }) {
  const path = usePath()
  useRouteFocus(path)
  useHashScroll(path)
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
