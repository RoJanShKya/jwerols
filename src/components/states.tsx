import type { ReactNode } from "react"
import { cn } from "@/lib/utils"
import {
  CircleAlert,
  Compass,
  Lock,
  RotateCw,
  type LucideIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { buttonVariants } from "@/components/ui/button-variants"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { Page } from "@/components/page"
import { ENTER } from "@/lib/motion"
import { errorMessage } from "@/lib/api"
import { onLinkClick } from "@/lib/route"

// An icon, a title, one line and an action only if there's a real one.
// "page": the only thing on the page, so no card around it. "inset": inside
// a list's card (a filtered list with no matches), so the list keeps its
// place.
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  variant = "page",
}: {
  icon: LucideIcon
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
  variant?: "page" | "inset"
}) {
  return (
    <Empty
      className={cn(
        ENTER,
        "gap-3 rounded-xl",
        variant === "page"
          ? "border-0 py-16"
          : "border border-solid bg-card py-12 shadow-card",
        className
      )}
    >
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  )
}

// What happened and what to do, with a Retry.
export function ErrorState({
  title = "Couldn't load this",
  error,
  onRetry,
  className,
}: {
  title?: string
  error: unknown
  onRetry?: () => void
  className?: string
}) {
  return (
    <div role="alert">
      <EmptyState
        icon={CircleAlert}
        title={title}
        description={errorMessage(error)}
        className={className}
        action={
          onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RotateCw aria-hidden="true" />
              Retry
            </Button>
          )
        }
      />
    </div>
  )
}

export function NoAccessPage({ title }: { title: string }) {
  return (
    <Page title={title}>
      <EmptyState
        icon={Lock}
        title="You don't have access"
        description="Ask an admin if you need this page."
      />
    </Page>
  )
}

export function NotFoundPage({
  title = "Page not found",
  description = "The link may be old or mistyped.",
  back = { label: "Go to the start page", href: "/" },
}: {
  title?: string
  description?: string
  // Where to go instead.
  back?: { label: string; href: string }
}) {
  return (
    // The empty state says it; the h1 is for screen readers and the tab.
    <Page title={title} titleHidden>
      <EmptyState
        icon={Compass}
        title={title}
        description={description}
        action={
          <a
            href={back.href}
            onClick={onLinkClick}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {back.label}
          </a>
        }
      />
    </Page>
  )
}

// Stays invisible for 250 ms, so quick loads don't flash a skeleton.
export function Delayed({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "animate-in duration-200 fill-mode-backwards fade-in",
        className
      )}
      style={{ animationDelay: "250ms" }}
      aria-busy="true"
    >
      <span className="sr-only">Loading…</span>
      {children}
    </div>
  )
}

// Rows of a list while it loads.
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <Delayed>
      <div className="divide-y overflow-hidden rounded-xl border bg-card shadow-card">
        {Array.from({ length: rows }, (_, index) => (
          // Shaped like a ListRow: title, meta, status on the right.
          <div
            key={index}
            className="flex min-h-14 items-center gap-4 px-4 py-3"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className="h-3.5 w-2/5" />
              <Skeleton className="h-3 w-1/4" />
            </div>
            <Skeleton className="h-3 w-16 max-sm:hidden" />
          </div>
        ))}
      </div>
    </Delayed>
  )
}
