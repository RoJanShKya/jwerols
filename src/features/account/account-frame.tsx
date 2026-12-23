import { useEffect, type ReactNode } from "react"
import { Heart, UserRound, type LucideIcon } from "lucide-react"

import { Page } from "@/components/page"
import { useAuth } from "@/lib/auth"
import { navigate, onLinkClick } from "@/lib/route"
import { cn } from "@/lib/utils"

const SECTIONS = [
  { id: "profile", label: "Profile", href: "/account", icon: UserRound },
  { id: "wishlist", label: "Wishlist", href: "/account/wishlist", icon: Heart },
] as const satisfies readonly {
  id: string
  label: string
  href: string
  icon: LucideIcon
}[]

export type AccountSection = (typeof SECTIONS)[number]["id"]

// The frame every account page shares: the title, a row of sections with the
// current one marked, then the page. Signed out, it sends the person to log
// in and brings them back to the page they asked for.
export function AccountFrame({
  current,
  documentTitle,
  children,
}: {
  current: AccountSection
  documentTitle: string
  children: ReactNode
}) {
  const { user, ready } = useAuth()
  const signedOut = ready && !user
  const here = SECTIONS.find((section) => section.id === current)?.href

  useEffect(() => {
    if (signedOut && here) {
      navigate(`/login?next=${encodeURIComponent(here)}`, { replace: true })
    }
  }, [signedOut, here])

  if (signedOut) return null
  return (
    <Page title="My account" documentTitle={documentTitle}>
      <nav aria-label="Account" className="mb-6">
        <ul className="flex flex-wrap gap-1">
          {SECTIONS.map(({ id, label, href, icon: Icon }) => (
            <li key={id}>
              <a
                href={href}
                onClick={onLinkClick}
                aria-current={id === current ? "page" : undefined}
                className={cn(
                  "inline-flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-muted-foreground outline-none md:h-9",
                  "transition-colors duration-150 hover:bg-hover hover:text-foreground motion-reduce:transition-none",
                  "focus-visible:ring-3 focus-visible:ring-ring aria-[current=page]:bg-selected aria-[current=page]:text-foreground"
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      {user ? children : null}
    </Page>
  )
}
