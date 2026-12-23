import type { ReactNode } from "react"
import { keyed } from "@/lib/keyed"
import { cn } from "@/lib/utils"

import { onLinkClick, useDocumentTitle } from "@/lib/route"

// The standard page frame: width, padding, a small title and optional actions
// on the right. Sets the tab title too ("Welcome · {{PROJECT_NAME}}").
export function Page({
  title,
  count,
  documentTitle,
  actions,
  children,
  width = "wide",
  className,
  titleHidden = false,
  bare = false,
}: {
  // The page renders its own visible h1 (a document's title, say).
  bare?: boolean
  title: ReactNode
  // A quiet number after the title ("Items 11").
  count?: number
  // The page still has its h1, but only for screen readers.
  titleHidden?: boolean
  // Defaults to `title` when that is plain text.
  documentTitle?: string
  actions?: ReactNode
  children: ReactNode
  width?: "wide" | "narrow"
  className?: string
}) {
  useDocumentTitle(
    documentTitle ?? (typeof title === "string" ? title : undefined)
  )
  return (
    <div
      className={cn(
        "mx-auto w-full px-4 pt-7 pb-16 sm:px-6",
        // Rows wider than about 1000 px pull title and status too far apart.
        width === "wide" ? "max-w-260" : "max-w-3xl",
        className
      )}
    >
      {!bare && (
        <div
          className={cn(
            "mb-4 flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2",
            titleHidden && !actions && "sr-only"
          )}
        >
          <h1 className="min-w-0 text-lg/[1.625rem] font-medium tracking-[-0.01em] wrap-break-word">
            {title}
            {count !== undefined && (
              <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">
                <span className="sr-only">, </span>
                {count}
              </span>
            )}
          </h1>
          {actions && (
            <div className="flex flex-wrap items-center gap-2">{actions}</div>
          )}
        </div>
      )}
      {children}
    </div>
  )
}

// A bordered card list, used for every list in the app.
export function ListCard({
  className,
  children,
  label,
}: {
  className?: string
  children: ReactNode
  label?: string
}) {
  return (
    <ul
      aria-label={label}
      className={cn(
        "list-enter min-w-0 divide-y overflow-hidden rounded-xl border bg-card shadow-card",
        className
      )}
    >
      {children}
    </ul>
  )
}

// Text parts are told apart by their text, anything else by its order.
function partLabel(part: ReactNode) {
  return typeof part === "string" || typeof part === "number"
    ? String(part)
    : "node"
}

// "Design · Kari Nordmann · Updated today". Separators are decoration. Each
// part carries its dot in front, and the row is shifted left by one dot
// width and clipped, so a wrapped line never starts (or ends) with a dot.
export function MetaLine({
  parts,
  className,
}: {
  parts: ReactNode[]
  className?: string
}) {
  const shown = parts.filter(
    (part) => part !== null && part !== false && part !== ""
  )
  if (shown.length === 0) return null
  return (
    <div
      className={cn(
        "overflow-x-clip text-meta text-muted-foreground",
        className
      )}
    >
      <p className="-ml-3 flex flex-wrap items-center">
        {keyed(shown, partLabel).map(({ key, item: part }) => (
          <span
            key={key}
            className="inline-flex min-w-0 items-center before:w-3 before:shrink-0 before:text-center before:text-subtle-foreground before:content-['·'_/_'']"
          >
            {part}
          </span>
        ))}
      </p>
    </div>
  )
}

// One row in a ListCard: a 14 px title that links (the whole row is the
// target), one meta line, and a trailing slot for a status or a hover
// action. On phones the trailing slot moves under the meta and the title
// can wrap to two lines.
export function ListRow({
  href,
  title,
  meta,
  trailing,
  actions,
  leading,
  className,
}: {
  // Omit for a row that isn't a link (it then has its own buttons).
  href?: string
  title: ReactNode
  meta?: ReactNode[]
  // Status, a chip or a quiet hint, read after the title.
  trailing?: ReactNode
  // Buttons that sit above the row link (they need their own target).
  actions?: ReactNode
  // An avatar or icon before the title.
  leading?: ReactNode
  className?: string
}) {
  return (
    <li
      className={cn(
        "group/row relative grid grid-cols-1 items-center gap-x-4 gap-y-1 px-4 py-2.5 transition-colors duration-150 hover:bg-hover motion-reduce:transition-none sm:grid-cols-[minmax(0,1fr)_auto]",
        // Two lines 56 px, one line 44 px.
        meta ? "min-h-14" : "min-h-11",
        className
      )}
    >
      <div className={cn("min-w-0", leading && "flex items-center gap-3")}>
        {leading}
        <div className="min-w-0 flex-1">
          {href ? (
            <a
              href={href}
              onClick={onLinkClick}
              className="block text-sm font-medium outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
            >
              <span
                title={typeof title === "string" ? title : undefined}
                className="block truncate max-sm:line-clamp-2 max-sm:whitespace-normal"
              >
                {title}
              </span>
            </a>
          ) : (
            <span
              title={typeof title === "string" ? title : undefined}
              className="block truncate text-sm font-medium max-sm:line-clamp-2 max-sm:whitespace-normal"
            >
              {title}
            </span>
          )}
          {meta && <MetaLine parts={meta} className="mt-0.5" />}
        </div>
      </div>
      {(trailing || actions) && (
        <div className="flex min-w-0 items-center gap-2 sm:justify-self-end">
          {trailing}
          {actions && (
            <div className="relative z-10 flex items-center">{actions}</div>
          )}
        </div>
      )}
    </li>
  )
}

// A label above a section of the page ("Due this week").
export function SectionLabel({
  id,
  children,
  className,
}: {
  id?: string
  children: ReactNode
  className?: string
}) {
  return (
    <h2
      id={id}
      className={cn(
        "mt-6 mb-2 text-meta font-medium text-muted-foreground",
        className
      )}
    >
      {children}
    </h2>
  )
}
