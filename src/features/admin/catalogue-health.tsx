import type { CatalogueHealthResponse, ProductStatus } from "@shared/api"
import { CircleCheck, TriangleAlert } from "lucide-react"

import { Button } from "@/components/ui/button"
import { onLinkClick } from "@/lib/route"
import { useResource } from "@/lib/resource"

// What in the catalogue needs fixing: products without a photo or a
// description (each opens the list filtered to them) and names used by more
// than one product that isn't archived. Shown above the product list.

const PATH = "/admin/products"
const STATUS: Record<ProductStatus, string> = {
  active: "Active",
  draft: "Draft",
  archived: "Archived",
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`

export function CatalogueHealth({
  onMissing,
}: {
  /** Show only the products missing a photo or a description. */
  onMissing: (missing: "photo" | "description") => void
}) {
  const { data } = useResource<CatalogueHealthResponse>(`/api${PATH}/health`)
  // Nothing while loading or on an error: the list below has its own states.
  if (!data) return null

  const problems = data.noPhoto + data.noDescription + data.duplicateGroups > 0
  if (!problems) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <CircleCheck aria-hidden="true" className="size-4 text-success" />
        Catalogue health: every product has a photo and a description, and no
        names repeat.
      </p>
    )
  }

  const hidden = data.duplicateGroups - data.duplicateNames.length
  return (
    <section
      aria-labelledby="catalogue-health"
      className="space-y-3 rounded-xl border bg-card p-4 sm:p-5"
    >
      <h2
        id="catalogue-health"
        className="flex items-center gap-2 text-sm font-medium"
      >
        <TriangleAlert aria-hidden="true" className="size-4 text-primary-ink" />
        Catalogue health
      </h2>
      {(data.noPhoto > 0 || data.noDescription > 0) && (
        <div className="flex flex-wrap gap-2">
          {data.noPhoto > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onMissing("photo")}
            >
              {plural(data.noPhoto, "product", "products")} without a photo
            </Button>
          )}
          {data.noDescription > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onMissing("description")}
            >
              {plural(data.noDescription, "product", "products")} without a
              description
            </Button>
          )}
        </div>
      )}
      {data.duplicateGroups > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm">
            {plural(data.duplicateGroups, "name is", "names are")} used more
            than once. Shoppers can&apos;t tell these apart in search.
          </h3>
          <ul className="space-y-1.5">
            {data.duplicateNames.map((group) => (
              <li key={group.products[0]?.id ?? group.name} className="text-sm">
                <span className="font-medium">{group.name}</span>
                <span className="text-muted-foreground">: </span>
                {group.products.map((p, i) => (
                  <span key={p.id}>
                    {i > 0 && <span className="text-muted-foreground">, </span>}
                    <a
                      href={`${PATH}/${p.id}`}
                      onClick={onLinkClick}
                      className="underline underline-offset-4 hover:text-primary-ink"
                    >
                      {p.sku}
                    </a>{" "}
                    <span className="text-muted-foreground">
                      ({STATUS[p.status]})
                    </span>
                  </span>
                ))}
              </li>
            ))}
          </ul>
          {hidden > 0 && (
            <p className="text-meta text-muted-foreground">
              And {plural(hidden, "more name", "more names")}. Fix these first
              to see the rest.
            </p>
          )}
        </div>
      )}
    </section>
  )
}
