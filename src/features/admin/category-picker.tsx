import type { AdminCategory } from "@shared/api"
import { Check } from "lucide-react"

import { FieldError, FieldLegend, FieldSet } from "@/components/ui/field"

// Choosing a category: every option in view, one tap each, grouped under its
// parent (Rings and Earrings under Jewellery). Native radio buttons, so the
// arrow keys, screen readers and the form all behave as people expect.

type Option = { id: string; label: string; hidden: boolean }
type Group = { id: string; heading: string | null; options: Option[] }

function groupsOf(categories: AdminCategory[]): Group[] {
  const roots = categories.filter((c) => c.parentId === null)
  const kids = (id: string) => categories.filter((c) => c.parentId === id)
  const plain = roots.filter((r) => kids(r.id).length === 0)
  const groups: Group[] = []
  if (plain.length > 0) {
    groups.push({
      id: "plain",
      heading: null,
      options: plain.map((c) => ({
        id: c.id,
        label: c.name,
        hidden: c.hidden,
      })),
    })
  }
  for (const root of roots) {
    const children = kids(root.id)
    if (children.length === 0) continue
    groups.push({
      id: root.id,
      heading: root.name,
      options: [
        // The parent itself stays a valid choice.
        { id: root.id, label: "General", hidden: root.hidden },
        ...children.map((c) => ({
          id: c.id,
          label: c.name,
          hidden: c.hidden,
        })),
      ],
    })
  }
  return groups
}

export function CategoryPicker({
  id,
  categories,
  value,
  onChange,
  error,
}: {
  /** The id of the first choice, so a refused save can put the cursor here. */
  id: string
  categories: AdminCategory[]
  value: string
  onChange: (value: string) => void
  error?: string
}) {
  const groups = groupsOf(categories)
  const firstId = groups[0]?.options[0]?.id
  return (
    <FieldSet
      role="radiogroup"
      aria-describedby={error ? `${id}-error` : undefined}
      aria-invalid={Boolean(error) || undefined}
    >
      <FieldLegend variant="label">Category</FieldLegend>
      {groups.map((group) => (
        <div
          key={group.id}
          role="group"
          aria-labelledby={group.heading ? `${id}-${group.id}` : undefined}
          className="space-y-2"
        >
          {group.heading && (
            <p
              id={`${id}-${group.id}`}
              className="text-meta text-muted-foreground"
            >
              {group.heading}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {group.options.map((option) => {
              return (
                <label
                  key={option.id}
                  className="relative flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border bg-background px-3.5 text-sm transition-colors duration-150 hover:bg-muted/50 has-checked:border-primary has-checked:bg-primary/5 has-checked:text-primary-ink has-focus-visible:ring-3 has-focus-visible:ring-ring/50 motion-reduce:transition-none dark:bg-input/30"
                >
                  <input
                    id={option.id === firstId ? id : undefined}
                    type="radio"
                    name={`${id}-choice`}
                    value={option.id}
                    checked={value === option.id}
                    onChange={() => onChange(option.id)}
                    className="peer sr-only"
                  />
                  <Check
                    className="hidden size-4 shrink-0 peer-checked:block"
                    aria-hidden="true"
                  />
                  <span>
                    {option.label}
                    {option.hidden && (
                      <span className="text-muted-foreground"> (hidden)</span>
                    )}
                  </span>
                </label>
              )
            })}
          </div>
        </div>
      ))}
      {groups.length === 0 && (
        <p className="text-sm text-muted-foreground">
          There are no categories yet. Add one on the Categories page first.
        </p>
      )}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </FieldSet>
  )
}
