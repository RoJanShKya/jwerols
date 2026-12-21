import { useState } from "react"
import type { ProductListResponse } from "@shared/api"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { ShopFilters } from "@/lib/catalogue"

// The filters. Every option comes from the products that exist in the
// category (the API's `facets`), so nothing here is decoration: a group with
// nothing to choose from is not shown.

type Props = {
  facets: ProductListResponse["facets"]
  filters: ShopFilters
  onChange: (change: Partial<ShopFilters>) => void
}

function Group({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <fieldset className="min-w-0 border-0 p-0">
      <legend className="mb-2 text-sm font-medium">{title}</legend>
      {children}
    </fieldset>
  )
}

function Choices({
  values,
  selected,
  onSelect,
}: {
  values: string[]
  selected: string | null
  onSelect: (value: string | null) => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {values.map((value) => {
        const pressed = selected?.toLowerCase() === value.toLowerCase()
        return (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={pressed ? "default" : "outline"}
            aria-pressed={pressed}
            className="max-md:h-10"
            onClick={() => onSelect(pressed ? null : value)}
          >
            {value}
          </Button>
        )
      })}
    </div>
  )
}

function PriceRange({ facets, filters, onChange }: Props) {
  const [min, setMin] = useState(() => filters.minPrice?.toString() ?? "")
  const [max, setMax] = useState(() => filters.maxPrice?.toString() ?? "")
  const [error, setError] = useState("")
  // "NPR 1,250" and "1 250" both mean 1250. Empty means no limit.
  const toNumber = (text: string): number | null | "invalid" => {
    const digits = text.replace(/npr|[\s,]/gi, "")
    if (digits === "") return null
    return /^\d+$/.test(digits) ? Number(digits) : "invalid"
  }
  return (
    <form
      className="flex flex-col gap-2"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        let low = toNumber(min)
        let high = toNumber(max)
        if (low === "invalid" || high === "invalid") {
          setError("Enter whole numbers, like 1500.")
          return
        }
        setError("")
        // A range typed the wrong way round still means what the person meant.
        if (low !== null && high !== null && low > high)
          [low, high] = [high, low]
        onChange({ minPrice: low, maxPrice: high })
      }}
    >
      <div className="flex items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-meta text-muted-foreground">
            Min<span className="sr-only"> price in NPR</span>
          </span>
          <Input
            inputMode="numeric"
            placeholder={facets.minPrice?.toString() ?? ""}
            value={min}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "price-error" : undefined}
            onChange={(event) => setMin(event.target.value)}
          />
        </label>
        <span aria-hidden="true" className="pb-2 text-muted-foreground">
          to
        </span>
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-meta text-muted-foreground">
            Max<span className="sr-only"> price in NPR</span>
          </span>
          <Input
            inputMode="numeric"
            placeholder={facets.maxPrice?.toString() ?? ""}
            value={max}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "price-error" : undefined}
            onChange={(event) => setMax(event.target.value)}
          />
        </label>
      </div>
      {error && (
        <p id="price-error" role="alert" className="text-meta text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" variant="outline" size="sm" className="max-md:h-10">
        Apply price
      </Button>
    </form>
  )
}

export function FilterPanel(props: Props) {
  const { facets, filters, onChange } = props
  return (
    <div className="flex flex-col gap-6">
      {facets.minPrice !== null && (
        <Group title="Price (NPR)">
          {/* Re-created when the URL changes the range (Clear all, Back). */}
          <PriceRange
            key={`${filters.minPrice}-${filters.maxPrice}`}
            {...props}
          />
        </Group>
      )}
      {facets.materials.length > 0 && (
        <Group title="Material">
          <Choices
            values={facets.materials}
            selected={filters.material}
            onSelect={(material) => onChange({ material })}
          />
        </Group>
      )}
      {facets.colors.length > 0 && (
        <Group title="Colour">
          <Choices
            values={facets.colors}
            selected={filters.color}
            onSelect={(color) => onChange({ color })}
          />
        </Group>
      )}
      <Group title="Availability">
        <label className="flex min-h-9 items-center gap-2 text-sm max-md:min-h-11">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={filters.inStock}
            onChange={(event) => onChange({ inStock: event.target.checked })}
          />
          In stock only
        </label>
      </Group>
    </div>
  )
}
