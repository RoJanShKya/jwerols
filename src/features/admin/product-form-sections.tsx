import type { ReactNode } from "react"
import { PRODUCT_LIMITS, STOCK_REASONS, type StockReason } from "@shared/api"

import { FormField } from "@/components/form-field"
import { FormSelect } from "@/components/form-select"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import {
  searchPreview,
  slugify,
  type Errors,
  type Values,
} from "@/features/admin/product-form-helpers"
import { REASON_LABELS } from "@/features/admin/product-edit-helpers"

// The sections of the product editor. Each one gets the values, a setter and
// the errors to show (the form shows errors only after a save attempt).

export type SectionProps = {
  values: Values
  set: <K extends keyof Values>(key: K) => (value: Values[K]) => void
  errors: Errors
}

export function Section({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <div>
        <h2 className="text-sm font-medium">{title}</h2>
        {description && (
          <p className="text-meta text-muted-foreground">{description}</p>
        )}
      </div>
      {children}
    </section>
  )
}

function TextArea({
  id,
  label,
  value,
  max,
  error,
  hint,
  onChange,
}: {
  id: string
  label: string
  value: string
  max: number
  error?: string
  hint?: string
  onChange: (value: string) => void
}) {
  return (
    <Field data-invalid={Boolean(error) || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Textarea
        id={id}
        value={value}
        rows={4}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={`${id}-help`}
        onChange={(event) => onChange(event.target.value)}
      />
      <p id={`${id}-help`} className="text-meta text-muted-foreground">
        {hint ? `${hint} ` : ""}
        {value.length} of {max}
      </p>
      {error && <FieldError>{error}</FieldError>}
    </Field>
  )
}

export function BasicsSection({
  values,
  set,
  errors,
  categories,
}: SectionProps & { categories: { id: string; label: string }[] }) {
  return (
    <Section title="Basics">
      <FormField
        id="p-name"
        label="Name"
        autoComplete="off"
        value={values.name}
        onChange={set("name")}
        error={errors.name}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          id="p-sku"
          label="SKU"
          autoComplete="off"
          value={values.sku}
          onChange={set("sku")}
          error={errors.sku}
          hint="The code you use to find it, such as JW-RING-001."
        />
        <Field data-invalid={Boolean(errors.categoryId) || undefined}>
          <FieldLabel htmlFor="p-category">Category</FieldLabel>
          <FormSelect
            id="p-category"
            value={values.categoryId}
            aria-invalid={Boolean(errors.categoryId) || undefined}
            onChange={(event) => set("categoryId")(event.target.value)}
          >
            <option value="">Choose a category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </FormSelect>
          {errors.categoryId && <FieldError>{errors.categoryId}</FieldError>}
        </Field>
      </div>
      <TextArea
        id="p-description"
        label="Description"
        value={values.description}
        max={PRODUCT_LIMITS.description}
        error={errors.description}
        hint="Needed to publish. Separate paragraphs with a blank line."
        onChange={set("description")}
      />
    </Section>
  )
}

export function PricingSection({
  values,
  set,
  errors,
  stockChanged,
  reason,
  onReason,
}: SectionProps & {
  /** Editing a product whose stock was changed in the form. */
  stockChanged: boolean
  reason: StockReason
  onReason: (reason: StockReason) => void
}) {
  return (
    <Section title="Price and stock">
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField
          id="p-price"
          label="Price (NPR)"
          inputMode="numeric"
          autoComplete="off"
          value={values.price}
          onChange={set("price")}
          error={errors.price}
        />
        <FormField
          id="p-sale"
          label="Discounted price (NPR)"
          optional
          inputMode="numeric"
          autoComplete="off"
          value={values.salePrice}
          onChange={set("salePrice")}
          error={errors.salePrice}
        />
        <FormField
          id="p-stock"
          label="In stock"
          inputMode="numeric"
          autoComplete="off"
          value={values.stock}
          onChange={set("stock")}
          error={errors.stock}
        />
      </div>
      {stockChanged && (
        <Field>
          <FieldLabel htmlFor="p-reason">Why did stock change?</FieldLabel>
          <FormSelect
            id="p-reason"
            value={reason}
            onChange={(event) => onReason(event.target.value as StockReason)}
          >
            {STOCK_REASONS.map((value) => (
              <option key={value} value={value}>
                {REASON_LABELS[value]}
              </option>
            ))}
          </FormSelect>
        </Field>
      )}
    </Section>
  )
}

function SwitchRow({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  id: string
  label: string
  hint: string
  checked: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <p className="text-meta text-muted-foreground">{hint}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  )
}

export function DetailsSection({ values, set, errors }: SectionProps) {
  return (
    <Section
      title="Details"
      description="Shown on the product page when filled in."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField
          id="p-material"
          label="Material"
          optional
          autoComplete="off"
          value={values.material}
          onChange={set("material")}
          error={errors.material}
        />
        <FormField
          id="p-color"
          label="Colour"
          optional
          autoComplete="off"
          value={values.color}
          onChange={set("color")}
          error={errors.color}
        />
        <FormField
          id="p-size"
          label="Size"
          optional
          autoComplete="off"
          value={values.size}
          onChange={set("size")}
          error={errors.size}
        />
      </div>
    </Section>
  )
}

// Where the piece shows in the shop beyond its own category. Kept near the
// top, not among the optional details, because it decides what customers see
// first on the home page.
export function ShowcaseSection({ values, set }: SectionProps) {
  return (
    <Section
      title="Home page"
      description="Choose whether customers see this piece first."
    >
      <SwitchRow
        id="p-bestseller"
        label="Bestseller"
        hint="Shows in Best Sellers on the home page, and first in its category."
        checked={values.isBestseller}
        onChange={set("isBestseller")}
      />
    </Section>
  )
}

export function SearchSection({ values, set, errors }: SectionProps) {
  const preview = searchPreview(values)
  return (
    <Section
      title="Search appearance"
      description="How the product reads in a search result. Leave empty to use the name and description."
    >
      <FormField
        id="p-slug"
        label="Web address"
        autoComplete="off"
        value={values.slug}
        onChange={set("slug")}
        error={errors.slug}
        placeholder={slugify(values.name)}
        hint="Changing it breaks links that already point to this product."
      />
      <FormField
        id="p-seo-title"
        label="Search title"
        optional
        autoComplete="off"
        value={values.seoTitle}
        onChange={set("seoTitle")}
        error={errors.seoTitle}
        hint={`${values.seoTitle.length} of ${PRODUCT_LIMITS.seoTitle}`}
      />
      <TextArea
        id="p-seo-description"
        label="Search description (optional)"
        value={values.seoDescription}
        max={PRODUCT_LIMITS.seoDescription}
        error={errors.seoDescription}
        onChange={set("seoDescription")}
      />
      <div
        aria-label="Preview of the search result"
        role="group"
        className="rounded-lg border bg-background p-3"
      >
        <p className="truncate text-meta text-muted-foreground">
          {preview.address}
        </p>
        <p className="truncate text-base font-medium text-primary">
          {preview.title}
        </p>
        <p className="line-clamp-2 text-sm text-muted-foreground">
          {preview.description}
        </p>
      </div>
    </Section>
  )
}
