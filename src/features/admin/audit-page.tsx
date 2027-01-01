import { useState } from "react"
import {
  AUDIT_ENTITIES,
  AUDIT_EXPORT_MAX,
  type AuditEntity,
  type AuditExportResponse,
  type AuditFilters,
  type AuditListResponse,
} from "@shared/api"
import { KNOWN_ACTIONS, actionLabel } from "@shared/audit"
import { Download, History, SearchX, X } from "lucide-react"

import { FormSelect } from "@/components/form-select"
import { Page } from "@/components/page"
import { EmptyState, ErrorState, ListSkeleton } from "@/components/states"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { AuditEntry } from "@/features/admin/audit-entry"
import { useReauth } from "@/features/admin/reauth"
import { post } from "@/lib/api"
import { notify, notifyError } from "@/lib/notify"
import { invalidate, useLatest, useResource } from "@/lib/resource"
import { navigate, useSearch } from "@/lib/route"

// /admin/audit: every recorded change, newest first (AD6-4). The filters
// live in the address, so a filtered view (say, one product's history from
// its editor) can be linked and reloaded.

const PATH = "/admin/audit"
const API = "/api/admin/audit"

const ENTITY_LABELS: Record<AuditEntity, string> = {
  product: "Products",
  category: "Categories",
  user: "Accounts",
}

type Filters = {
  who: string
  entity: AuditEntity | ""
  entityId: string
  action: string
  /** Dates as the browser shows them (YYYY-MM-DD), both days included. */
  from: string
  to: string
  page: number
}
type Apply = (next: Partial<Filters>) => void

const DAY = /^\d{4}-\d{2}-\d{2}$/

function parse(search: string): Filters {
  const p = new URLSearchParams(search)
  const entity = p.get("entity") ?? ""
  const page = Number(p.get("page"))
  const day = (key: string) => {
    const value = p.get(key) ?? ""
    return DAY.test(value) ? value : ""
  }
  return {
    who: p.get("who") ?? "",
    entity: (AUDIT_ENTITIES as readonly string[]).includes(entity)
      ? (entity as AuditEntity)
      : "",
    entityId: p.get("entityId") ?? "",
    action: p.get("action") ?? "",
    from: day("from"),
    to: day("to"),
    page: Number.isInteger(page) && page > 1 ? page : 1,
  }
}

function toQuery(f: Filters) {
  const p = new URLSearchParams()
  if (f.who) p.set("who", f.who)
  if (f.entity) p.set("entity", f.entity)
  if (f.entityId) p.set("entityId", f.entityId)
  if (f.action) p.set("action", f.action)
  if (f.from) p.set("from", f.from)
  if (f.to) p.set("to", f.to)
  if (f.page > 1) p.set("page", String(f.page))
  return p.toString()
}

// Local days to the server's ISO times: from the start of `from` to the end
// of `to`, in the admin's own time zone.
function toApi(f: Filters): AuditFilters {
  const start = (day: string) => new Date(`${day}T00:00:00`)
  const end = (day: string) => {
    const next = start(day)
    next.setDate(next.getDate() + 1)
    return next
  }
  return {
    ...(f.who && { who: f.who }),
    ...(f.entity && { entity: f.entity }),
    ...(f.entityId && { entityId: f.entityId }),
    ...(f.action && { action: f.action }),
    ...(f.from && { from: start(f.from).toISOString() }),
    ...(f.to && { to: end(f.to).toISOString() }),
  }
}

function apiQuery(f: Filters) {
  const p = new URLSearchParams(toApi(f) as Record<string, string>)
  if (f.page > 1) p.set("page", String(f.page))
  return p.toString()
}

function saveFile(name: string, text: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: "text/csv;charset=utf-8" })
  )
  const link = document.createElement("a")
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

function FilterBar({
  filters,
  apply,
  data,
}: {
  filters: Filters
  apply: Apply
  data: AuditListResponse | undefined
}) {
  const backwards = filters.from && filters.to && filters.from > filters.to
  return (
    <div className="mb-4 flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <FormSelect
          aria-label="Who"
          value={filters.who}
          onChange={(e) => apply({ who: e.target.value })}
        >
          <option value="">Everyone</option>
          <option value="admins">Admins only</option>
          {data?.people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name || person.email}
              {person.role === "admin" ? " (admin)" : ""}
            </option>
          ))}
          <option value="system">System</option>
        </FormSelect>
        <FormSelect
          aria-label="Record type"
          value={filters.entity}
          onChange={(e) =>
            apply({
              entity: e.target.value as Filters["entity"],
              entityId: "",
            })
          }
        >
          <option value="">All records</option>
          {AUDIT_ENTITIES.map((entity) => (
            <option key={entity} value={entity}>
              {ENTITY_LABELS[entity]}
            </option>
          ))}
        </FormSelect>
        <FormSelect
          aria-label="Action"
          value={filters.action}
          onChange={(e) => apply({ action: e.target.value })}
        >
          <option value="">All actions</option>
          {KNOWN_ACTIONS.map((action) => (
            <option key={action} value={action}>
              {actionLabel(action)}
            </option>
          ))}
        </FormSelect>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:max-w-md">
        <div className="space-y-1">
          <Label htmlFor="audit-from">From</Label>
          <Input
            id="audit-from"
            type="date"
            value={filters.from}
            max={filters.to || undefined}
            onChange={(e) => apply({ from: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="audit-to">To</Label>
          <Input
            id="audit-to"
            type="date"
            value={filters.to}
            min={filters.from || undefined}
            onChange={(e) => apply({ to: e.target.value })}
          />
        </div>
      </div>
      {backwards && (
        <p role="status" className="text-meta text-muted-foreground">
          The From date is after the To date, so nothing can match.
        </p>
      )}
      {filters.entityId && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>
            Showing one record:{" "}
            <span className="font-medium">
              {data?.entries[0]?.entityName ?? "this record"}
            </span>
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => apply({ entityId: "" })}
          >
            <X aria-hidden="true" />
            Show all records
          </Button>
        </div>
      )}
    </div>
  )
}

function Pager({
  page,
  pages,
  apply,
}: {
  page: number
  pages: number
  apply: Apply
}) {
  if (pages <= 1) return null
  return (
    <nav
      aria-label="Pages"
      className="mt-4 flex items-center justify-between gap-3 text-sm"
    >
      <Button
        variant="outline"
        size="sm"
        disabled={page <= 1}
        onClick={() => apply({ page: page - 1 })}
      >
        Newer
      </Button>
      <span className="text-muted-foreground tabular-nums">
        Page {page} of {pages}
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={page >= pages}
        onClick={() => apply({ page: page + 1 })}
      >
        Older
      </Button>
    </nav>
  )
}

function Results({
  list,
  data,
  filtered,
  apply,
  onClear,
}: {
  list: { error: unknown; reload: () => void }
  data: AuditListResponse | undefined
  filtered: boolean
  apply: Apply
  onClear: () => void
}) {
  if (list.error && !data) {
    return <ErrorState error={list.error} onRetry={list.reload} />
  }
  if (!data) return <ListSkeleton rows={6} />
  if (data.total === 0) {
    return filtered ? (
      <EmptyState
        variant="inset"
        icon={SearchX}
        title="Nothing matches"
        description="Try fewer filters or a wider date range."
        action={
          <Button variant="outline" size="sm" onClick={onClear}>
            Clear filters
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon={History}
        title="Nothing recorded yet"
        description="Every change an admin makes shows up here, with who made it and when."
      />
    )
  }
  return (
    <>
      <ul aria-label="Activity" className="divide-y rounded-xl border bg-card">
        {data.entries.map((entry) => (
          <AuditEntry key={entry.id} entry={entry} />
        ))}
      </ul>
      <Pager
        page={data.page}
        pages={Math.max(1, Math.ceil(data.total / data.pageSize))}
        apply={apply}
      />
    </>
  )
}

export function AuditPage() {
  const filters = parse(useSearch())
  const apply: Apply = (next) => {
    const text = toQuery({ ...filters, page: 1, ...next })
    navigate(text ? `${PATH}?${text}` : PATH, { replace: true })
  }
  const query = apiQuery(filters)
  const list = useResource<AuditListResponse>(
    `${API}${query ? `?${query}` : ""}`
  )
  const data = useLatest(list.data)
  const { perform, dialog } = useReauth()
  const [exporting, setExporting] = useState(false)
  const filtered = toQuery({ ...filters, page: 1 }) !== ""

  async function exportCsv() {
    setExporting(true)
    try {
      await perform(async () => {
        const res = await post<AuditExportResponse>(
          `${API}/export`,
          toApi(filters)
        )
        saveFile(res.filename, res.csv)
        // The export is itself recorded, so the list has a new row.
        invalidate(API)
        notify(
          `Exported ${res.rows.toLocaleString("en-IN")} ${res.rows === 1 ? "row" : "rows"}`,
          res.capped
            ? {
                description: `Only the newest ${AUDIT_EXPORT_MAX.toLocaleString("en-IN")} were included. Narrow the dates to export the rest.`,
              }
            : undefined
        )
      })
    } catch (caught) {
      notifyError("Couldn't export the activity", caught)
    } finally {
      setExporting(false)
    }
  }

  return (
    <Page
      title="Activity"
      count={data?.total}
      actions={
        <Button
          variant="outline"
          size="sm"
          disabled={exporting || !data || data.total === 0}
          onClick={() => void exportCsv()}
        >
          <Download aria-hidden="true" />
          {exporting ? "Exporting…" : "Export"}
        </Button>
      }
    >
      {dialog}
      <FilterBar filters={filters} apply={apply} data={data} />
      <Results
        list={list}
        data={data}
        filtered={filtered}
        apply={apply}
        onClear={() => navigate(PATH, { replace: true })}
      />
    </Page>
  )
}
