import { useEffect, useState, type ReactNode } from "react"
import {
  ChevronDown,
  LogOut,
  Search,
  Store,
  UserPlus,
  type LucideIcon,
} from "lucide-react"

import { AppShell } from "@/components/app-shell"
import { NoAccessPage } from "@/components/states"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Delayed } from "@/components/states"
import { Skeleton } from "@/components/ui/skeleton"
import { onUnauthorized, errorMessage } from "@/lib/api"
import { sessionEnded, signOut, useAuth } from "@/lib/auth"
import { ADMIN_NAV, sectionOf } from "@/lib/nav"
import { notify } from "@/lib/notify"
import { navigate, useRoute } from "@/lib/route"
import { APP_NAME } from "@/lib/app"
import { requestInvite } from "@/features/admin/invite-request"

// The admin area's frame: only signed-in admins get past it. It adds the
// admin sidebar, the ⌘K palette, the account menu and the breadcrumb.

type Command = {
  id: string
  label: string
  icon: LucideIcon
  run: () => void
}

function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  )
}

async function logOut() {
  try {
    await signOut()
    navigate("/login")
  } catch (error) {
    notify("Couldn't log out", {
      type: "error",
      description: errorMessage(error),
    })
  }
}

function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const go = (path: string) => () => navigate(path)
  const pages: Command[] = ADMIN_NAV.map(({ id, label, icon, path }) => ({
    id,
    label,
    icon,
    run: go(path),
  }))
  const actions: Command[] = [
    {
      id: "invite",
      label: "Invite an admin",
      icon: UserPlus,
      run: () => {
        requestInvite()
        navigate("/admin/admins")
      },
    },
    { id: "shop", label: "Back to the shop", icon: Store, run: go("/") },
    { id: "logout", label: "Log out", icon: LogOut, run: () => void logOut() },
  ]
  const groups = [
    { heading: "Go to", items: pages },
    { heading: "Do", items: actions },
  ]
  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Search the admin area"
      description="Type to find a page or an action."
    >
      <Command>
        <CommandInput placeholder="Search pages and actions" />
        <CommandList>
          <CommandEmpty>Nothing matches that.</CommandEmpty>
          {groups.map(({ heading, items }) => (
            <CommandGroup key={heading} heading={heading}>
              {items.map(({ id, label, icon: Icon, run }) => (
                <CommandItem
                  key={id}
                  value={label}
                  onSelect={() => {
                    onOpenChange(false)
                    run()
                  }}
                >
                  <Icon aria-hidden="true" />
                  {label}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  )
}

function AccountMenu({ name, email }: { name: string; email: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="sm" className="max-w-40 gap-1.5">
            <span className="truncate">{name}</span>
            <ChevronDown aria-hidden="true" />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate font-normal">
            {email}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => navigate("/")}>
          <Store aria-hidden="true" />
          Back to the shop
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void logOut()}>
          <LogOut aria-hidden="true" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Crumbs() {
  const section = sectionOf(useRoute(), ADMIN_NAV)
  return (
    <Breadcrumb className="border-b bg-background/60 px-4 py-2 sm:px-5">
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink href="/admin" onClick={onCrumb}>
            Admin
          </BreadcrumbLink>
        </BreadcrumbItem>
        {section && section.id !== "today" && (
          <>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{section.label}</BreadcrumbPage>
            </BreadcrumbItem>
          </>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  )
}

function onCrumb(event: React.MouseEvent<HTMLAnchorElement>) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)
    return
  event.preventDefault()
  navigate("/admin")
}

export function AdminLayout({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth()
  const [searching, setSearching] = useState(false)
  const isAdmin = user?.role === "admin"

  // A session that ended while the page was open (12 hours, or turned off).
  useEffect(() => {
    if (!isAdmin) return
    return onUnauthorized(() => {
      sessionEnded()
      notify("You were signed out", {
        type: "info",
        description: "Sign in again to carry on.",
      })
    })
  }, [isAdmin])

  // Signed out: to the sign-in page, and back here afterwards.
  useEffect(() => {
    // Only from an admin page: a second run of this effect (React's dev
    // double run) would otherwise wrap the sign-in address inside itself.
    if (ready && !user && window.location.pathname.startsWith("/admin")) {
      const here = window.location.pathname + window.location.search
      navigate(`/login?next=${encodeURIComponent(here)}`, { replace: true })
    }
  }, [ready, user])

  useEffect(() => {
    if (!isAdmin) return
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setSearching((open) => !open)
      } else if (event.key === "/" && !isTyping(event.target)) {
        event.preventDefault()
        setSearching(true)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [isAdmin])

  if (!ready || !user) {
    return (
      <Delayed className="mx-auto max-w-260 space-y-3 px-4 pt-7 sm:px-6">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-40 w-full" />
      </Delayed>
    )
  }
  if (!isAdmin) {
    return <NoAccessPage title="Admin" />
  }
  return (
    <AppShell
      nav={ADMIN_NAV}
      label={`${APP_NAME} Admin`}
      home="/admin"
      beforeMain={<Crumbs />}
      actions={
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSearching(true)}
            aria-label="Search pages and actions"
            className="text-muted-foreground"
          >
            <Search aria-hidden="true" />
            <span className="max-sm:hidden">Search</span>
            <kbd className="ml-1 text-xs max-sm:hidden">Ctrl K</kbd>
          </Button>
          <AccountMenu name={user.name} email={user.email} />
        </>
      }
    >
      {children}
      <CommandPalette open={searching} onOpenChange={setSearching} />
    </AppShell>
  )
}
