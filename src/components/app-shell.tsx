import { useEffect, useState, type ReactNode } from "react"
import { Menu, Monitor, Moon, Sun } from "lucide-react"

import { LiveRegion } from "@/components/live-region"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { APP_NAME } from "@/lib/app"
import { FADE } from "@/lib/motion"
import { NAV, sectionOf, type NavItem } from "@/lib/nav"
import { onLinkClick, usePath, useRoute } from "@/lib/route"
import { useRouteFocus } from "@/lib/route-focus"
import { cn } from "@/lib/utils"

// The app frame (DESIGN_SYSTEM §7): a white sidebar on wide screens, a
// slide-in menu on phones and tablets, a sticky white top bar, and the
// canvas behind the page. Pages fade in on route changes and focus moves to
// their h1 (src/lib/route-focus.ts).

// {{LOGO}}: swap the wordmark for the brand logo (public/brand/), with a
// dark-mode version if it has dark text.
function HomeLink({
  className,
  label = APP_NAME,
  href = "/",
}: {
  className?: string
  label?: string
  href?: string
}) {
  return (
    <a
      href={href}
      onClick={onLinkClick}
      className={cn(
        "flex min-w-0 items-center gap-2 rounded-md text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        className
      )}
    >
      <img src="/favicon.svg" alt="" className="size-5 shrink-0" />
      <span className="truncate">{label}</span>
    </a>
  )
}

function NavItems({
  items,
  onNavigate,
}: {
  items: NavItem[]
  onNavigate?: () => void
}) {
  const active = sectionOf(useRoute(), items)
  return (
    <ul className="flex flex-col gap-0.5">
      {items.map(({ id, label, icon: Icon, path }) => {
        const current = active?.id === id
        return (
          <li key={id}>
            <a
              href={path}
              aria-current={current ? "page" : undefined}
              onClick={(event) => {
                onLinkClick(event)
                onNavigate?.()
              }}
              className={cn(
                "group/nav flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                current
                  ? "bg-selected font-medium text-foreground"
                  : "text-muted-foreground hover:bg-hover hover:text-foreground"
              )}
            >
              <Icon
                className="size-4 shrink-0 transition-transform duration-300 ease-ios motion-safe:group-hover/nav:-rotate-6"
                aria-hidden="true"
              />
              <span className="min-w-0 truncate">{label}</span>
            </a>
          </li>
        )
      })}
    </ul>
  )
}

// Phones and tablets: the navigation slides in from the left.
function MobileNav({ items, label }: { items: NavItem[]; label: string }) {
  const [open, setOpen] = useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Open menu"
            className="-ml-2 lg:hidden"
          >
            <Menu aria-hidden="true" />
          </Button>
        }
      />
      <SheetContent
        side="left"
        className="flex w-[min(18rem,85vw)] flex-col gap-0 bg-background p-0"
      >
        <SheetTitle className="sr-only">Menu</SheetTitle>
        <div className="flex h-13 shrink-0 items-center px-4">
          <HomeLink label={label} />
        </div>
        <nav aria-label="Main" className="px-2 pb-2">
          <NavItems items={items} onNavigate={() => setOpen(false)} />
        </nav>
      </SheetContent>
    </Sheet>
  )
}

const THEMES = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const

export function ThemeMenu({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Theme"
            title="Theme"
            className={cn("group/theme", className)}
          >
            <Sun
              className="transition-transform duration-300 ease-ios motion-safe:group-hover/theme:rotate-45 dark:hidden"
              aria-hidden="true"
            />
            <Moon
              className="hidden transition-transform duration-300 ease-ios motion-safe:group-hover/theme:-rotate-12 dark:block"
              aria-hidden="true"
            />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Theme</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={theme}
            onValueChange={(value) => setTheme(value as typeof theme)}
          >
            {THEMES.map(({ value, label, icon: Icon }) => (
              <DropdownMenuRadioItem key={value} value={value} closeOnClick>
                <Icon aria-hidden="true" />
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// True once the page has scrolled, so the top bar can lift off the content.
function useScrolled() {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 4)
    update()
    window.addEventListener("scroll", update, { passive: true })
    return () => window.removeEventListener("scroll", update)
  }, [])
  return scrolled
}

export function AppShell({
  children,
  nav = NAV,
  label = APP_NAME,
  home = "/",
  actions,
  beforeMain,
}: {
  children: ReactNode
  nav?: NavItem[]
  // The name beside the logo ("JWEROLS Admin").
  label?: string
  home?: string
  // Buttons in the top bar before the theme menu (search, account).
  actions?: ReactNode
  // Under the top bar, above the page (breadcrumbs).
  beforeMain?: ReactNode
}) {
  const scrolled = useScrolled()
  const path = usePath()
  useRouteFocus(path)

  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:ring-3 focus:ring-ring/50"
      >
        Skip to content
      </a>

      {/* Wide screens: a sidebar. */}
      <aside
        aria-label="Sidebar"
        className="sticky top-0 hidden h-svh min-w-0 flex-col overflow-hidden border-r bg-background lg:flex"
      >
        <div className="flex h-13 shrink-0 items-center px-4">
          <HomeLink label={label} href={home} />
        </div>
        <nav aria-label="Main" className="flex-1 px-2 pb-2">
          <NavItems items={nav} />
        </nav>
      </aside>

      <div className="min-h-svh min-w-0 canvas-surface">
        <header
          data-scrolled={scrolled}
          className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur-xl transition-shadow duration-300 ease-enter data-[scrolled=true]:shadow-bar"
        >
          <div className="flex h-13 items-center gap-2 px-4 sm:px-5">
            <MobileNav items={nav} label={label} />
            <HomeLink className="lg:hidden" label={label} href={home} />
            <div className="ml-auto flex shrink-0 items-center gap-1.5">
              {actions}
              <ThemeMenu />
            </div>
          </div>
        </header>
        {beforeMain}
        {/* Wide tap areas can poke out on narrow phones; clip them so the
            page never scrolls sideways. */}
        <main id="main" className="min-w-0 overflow-x-clip outline-none">
          {/* Each page fades in (200 ms, opacity only). */}
          <div key={path} className={FADE}>
            {children}
          </div>
        </main>
        <LiveRegion />
      </div>
    </div>
  )
}
