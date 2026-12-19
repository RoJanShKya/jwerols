import { useState, type ReactNode } from "react"
import { LogOut, Menu, ShoppingBag, User } from "lucide-react"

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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { SHOP_FACTS, SECTION_LINKS } from "@/features/storefront/data"
import { SearchButton } from "@/features/storefront/search-button"
import { APP_NAME } from "@/lib/app"
import { signOut, useAuth } from "@/lib/auth"
import { FADE } from "@/lib/motion"
import { notify, notifyError } from "@/lib/notify"
import { onLinkClick, usePath, useRoute, useSearch } from "@/lib/route"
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
  const links = useNavLinks()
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
            {links.map(({ href, label, spa }) => (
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
        <div className="mt-auto flex items-center justify-between border-t px-4 py-2 sm:hidden">
          <span className="text-sm text-muted-foreground">Theme</span>
          <ThemeMenu className="size-11" />
        </div>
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
        className={cn(buttonVariants({ variant: "ghost", size: "icon" }), size)}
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
            className={size}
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
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-4 sm:px-6 lg:px-10">
        <MobileMenu />
        {/* Tall enough to tap on a phone (44px), as the other header buttons. */}
        <Wordmark className="inline-flex min-h-11 items-center md:min-h-0" />
        <nav aria-label="Main" className="ml-8 hidden md:block">
          <ul className="flex items-center gap-1">
            {links.map(({ href, label, spa }) => (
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
          <SearchButton />
          {/* Phones are too narrow for four buttons: theme moves into the menu. */}
          <ThemeMenu className="size-11 max-sm:hidden md:size-9" />
          <AccountMenu />
          <CartSheet />
        </div>
      </div>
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
