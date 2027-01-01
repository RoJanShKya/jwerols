import type { AuditRow } from "@shared/api"
import { actionLabel, describeChanges } from "@shared/audit"
import { ChevronDown } from "lucide-react"

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { onLinkClick } from "@/lib/route"

// One row of the activity log: what happened in plain words, who and when,
// and (on request) every stored value before and after.

const WHEN = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
})
// Shown before the first few changes; the rest wait for "Show details".
const SHOWN = 3

function who(entry: AuditRow) {
  if (entry.actor) return entry.actor.name || entry.actor.email
  return entry.actorId === "system" ? "System" : "Deleted account"
}

const GONE: Record<string, string> = {
  product: "a deleted product",
  category: "a deleted category",
  user: "a deleted account",
}

function recordName(entry: AuditRow) {
  // A reorder names the parent whose children moved, not one record;
  // the top level has no parent (worker/routes/admin-categories.ts).
  if (entry.action === "category.reorder") {
    return entry.entityName
      ? `Categories under ${entry.entityName}`
      : "Top-level categories"
  }
  return entry.entityName ?? GONE[entry.entity] ?? "a deleted record"
}

function RecordLink({ entry }: { entry: AuditRow }) {
  const name = recordName(entry)
  if (entry.entity === "product" && entry.entityName !== null) {
    return (
      <a
        href={`/admin/products/${entry.entityId}`}
        onClick={onLinkClick}
        className="underline underline-offset-4 hover:text-primary-ink"
      >
        {name}
      </a>
    )
  }
  return <span>{name}</span>
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const raw = (value: unknown) =>
  value === undefined ? "" : JSON.stringify(value)

function StoredValues({ entry }: { entry: AuditRow }) {
  const before = asRecord(entry.before)
  const after = asRecord(entry.after)
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])]
  if (keys.length === 0) {
    return (
      <p className="text-meta text-muted-foreground">
        No values were stored for this change.
      </p>
    )
  }
  return (
    <div className="overflow-x-auto">
      <Table className="text-meta">
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Field</TableHead>
            <TableHead scope="col">Before</TableHead>
            <TableHead scope="col">After</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {keys.map((key) => (
            <TableRow key={key}>
              <TableCell className="font-mono">{key}</TableCell>
              <TableCell className="font-mono break-all whitespace-normal">
                {raw(before[key])}
              </TableCell>
              <TableCell className="font-mono break-all whitespace-normal">
                {raw(after[key])}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

export function AuditEntry({ entry }: { entry: AuditRow }) {
  const changes = describeChanges(entry.before, entry.after)
  const at = new Date(entry.at)
  return (
    <li className="space-y-1.5 px-4 py-3 sm:px-5">
      <p className="text-sm">
        <span className="font-medium">{actionLabel(entry.action)}</span>
        {entry.entity !== "audit" && (
          <>
            <span className="text-muted-foreground"> · </span>
            <RecordLink entry={entry} />
          </>
        )}
      </p>
      <p className="text-meta text-muted-foreground">
        {who(entry)} ·{" "}
        <time dateTime={entry.at} title={at.toISOString()}>
          {WHEN.format(at)}
        </time>
      </p>
      {changes.length > 0 && (
        <ul className="space-y-0.5 text-sm">
          {changes.slice(0, SHOWN).map((line) => (
            <li key={line}>{line}</li>
          ))}
          {changes.length > SHOWN && (
            <li className="text-muted-foreground">
              And {changes.length - SHOWN} more in the details.
            </li>
          )}
        </ul>
      )}
      <Collapsible>
        <CollapsibleTrigger className="group inline-flex min-h-9 items-center gap-1 rounded-md text-meta text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
          <ChevronDown
            aria-hidden="true"
            className="size-4 transition-transform group-data-[panel-open]:rotate-180 motion-reduce:transition-none"
          />
          Show details
        </CollapsibleTrigger>
        <CollapsibleContent className="pt-1">
          <StoredValues entry={entry} />
        </CollapsibleContent>
      </Collapsible>
    </li>
  )
}
