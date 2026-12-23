import { useState, type FormEvent } from "react"
import {
  CATEGORY_NAME_MAX,
  type AdminCategoriesResponse,
  type AdminCategory,
  type CreateCategoryRequest,
  type ReorderCategoriesRequest,
  type UpdateCategoryRequest,
} from "@shared/api"
import {
  ArrowDown,
  ArrowUp,
  FolderPlus,
  FolderTree,
  MoreHorizontal,
} from "lucide-react"

import { FormAlert, FormField } from "@/components/form-field"
import { FormSelect } from "@/components/form-select"
import { ListCard, ListRow, Page } from "@/components/page"
import { EmptyState, ErrorState, ListSkeleton } from "@/components/states"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { announce } from "@/lib/announce"
import { del, errorMessage, patch, post, put } from "@/lib/api"
import { notify, notifyError } from "@/lib/notify"
import { invalidate, setResource, useResource } from "@/lib/resource"
import { cn } from "@/lib/utils"

// The category tree editor (AD2-5): add, rename, move, hide, reorder and
// remove. The tree is two levels deep. A category's web address is chosen
// when it is made and never changes, so links to it keep working.

const LIST = "/api/admin/categories"

// The same rule as the server's slugFor (worker/routes/admin-categories.ts).
function slugify(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "")
}

// Every answer is the whole list again: keep it, and tell the shop's own
// category list to reload.
function keep(list: AdminCategoriesResponse) {
  setResource(LIST, list)
  invalidate("/api/categories")
}

type Editing =
  | { mode: "create"; parentId: string | null }
  | { mode: "edit"; category: AdminCategory }

function CategoryDialog({
  editing,
  roots,
  onClose,
}: {
  editing: Editing | null
  roots: AdminCategory[]
  onClose: () => void
}) {
  // Re-mounted for each category, so the form always starts fresh.
  return (
    <Dialog open={editing !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {editing && (
          <CategoryForm
            key={editing.mode === "edit" ? editing.category.id : "new"}
            editing={editing}
            roots={roots}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

// Creates or updates; throws the server's message when it refuses.
async function saveCategory(
  category: AdminCategory | null,
  name: string,
  address: string,
  parentId: string
) {
  const parent = parentId === "" ? null : parentId
  if (category) {
    const body: UpdateCategoryRequest = {}
    if (name !== category.name) body.name = name
    if (parent !== category.parentId) body.parentId = parent
    if (Object.keys(body).length === 0) return
    keep(await patch<AdminCategoriesResponse>(`${LIST}/${category.id}`, body))
    notify("Category saved")
    return
  }
  const body: CreateCategoryRequest = { name, slug: address, parentId: parent }
  keep(await post<AdminCategoriesResponse>(LIST, body))
  notify(`${name} added`)
}

function FormHeader({ editing }: { editing: boolean }) {
  return (
    <DialogHeader>
      <DialogTitle>{editing ? "Edit category" : "Add a category"}</DialogTitle>
      <DialogDescription>
        {editing
          ? "Rename it or move it to another main category. Its web address stays the same."
          : "It shows in the shop menu once it holds products and is not hidden."}
      </DialogDescription>
    </DialogHeader>
  )
}

function ParentSelect({
  value,
  onChange,
  roots,
  selfId,
  locked,
}: {
  value: string
  onChange: (value: string) => void
  roots: AdminCategory[]
  selfId: string | null
  locked: boolean
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="category-parent" className="text-sm font-medium">
        Goes under
      </label>
      <FormSelect
        id="category-parent"
        value={value}
        disabled={locked}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Top level</option>
        {roots
          .filter((root) => root.id !== selfId)
          .map((root) => (
            <option key={root.id} value={root.id}>
              {root.name}
            </option>
          ))}
      </FormSelect>
      {locked && (
        <p className="text-meta text-muted-foreground">
          It has subcategories, so it stays at the top level.
        </p>
      )}
    </div>
  )
}

// The web address follows the name until the person types their own.
function useAddress(name: string) {
  const [typed, setTyped] = useState<string | null>(null)
  return [typed ?? slugify(name), setTyped] as const
}

// What is wrong with the form. Errors show only after a submit attempt.
function checkForm(
  submitted: boolean,
  name: string,
  address: string,
  editing: boolean
) {
  const nameBad = !name.trim()
  const addressBad = !editing && !address
  return {
    valid: !nameBad && !addressBad,
    nameError: submitted && nameBad ? "Enter a name." : undefined,
    addressError:
      submitted && addressBad
        ? "Use letters or numbers in the name or the web address."
        : undefined,
  }
}

function CategoryForm({
  editing,
  roots,
  onClose,
}: {
  editing: Editing
  roots: AdminCategory[]
  onClose: () => void
}) {
  const category = editing.mode === "edit" ? editing.category : null
  const [name, setName] = useState(category?.name ?? "")
  const [address, setAddress] = useAddress(name)
  const [parentId, setParentId] = useState<string>(
    (editing.mode === "edit" ? editing.category.parentId : editing.parentId) ??
      ""
  )
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { nameError, addressError, valid } = checkForm(
    submitted,
    name,
    address,
    category !== null
  )
  // A main category with subcategories can't go under another one.
  const locked = category !== null && category.childCount > 0

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    if (!valid) return
    setBusy(true)
    setError(null)
    try {
      await saveCategory(category, name.trim(), address, parentId)
      onClose()
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <FormHeader editing={category !== null} />
      <FormField
        id="category-name"
        label="Name"
        autoComplete="off"
        maxLength={CATEGORY_NAME_MAX}
        value={name}
        onChange={setName}
        error={nameError}
      />
      {!category && (
        <FormField
          id="category-slug"
          label="Web address"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={address}
          onChange={setAddress}
          error={addressError}
          hint={`/shop/${address || "…"}. It can't be changed later.`}
        />
      )}
      <ParentSelect
        value={parentId}
        onChange={setParentId}
        roots={roots}
        selfId={category?.id ?? null}
        locked={locked}
      />
      {error && <FormAlert>{error}</FormAlert>}
      <DialogFooter>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : category ? "Save" : "Add category"}
        </Button>
      </DialogFooter>
    </form>
  )
}

function RowActions({
  category,
  first,
  last,
  disabled,
  onMove,
  onEdit,
  onAddChild,
  onToggleHidden,
  onDelete,
}: {
  category: AdminCategory
  first: boolean
  last: boolean
  disabled: boolean
  onMove: (direction: -1 | 1) => void
  onEdit: () => void
  onAddChild: () => void
  onToggleHidden: () => void
  onDelete: () => void
}) {
  const empty = category.productCount === 0 && category.childCount === 0
  return (
    <div className="flex items-center">
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Move ${category.name} up`}
        aria-disabled={disabled || first}
        className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
        onClick={() => {
          if (!disabled && !first) onMove(-1)
        }}
      >
        <ArrowUp aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Move ${category.name} down`}
        aria-disabled={disabled || last}
        className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
        onClick={() => {
          if (!disabled && !last) onMove(1)
        }}
      >
        <ArrowDown aria-hidden="true" />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Actions for ${category.name}`}
              disabled={disabled}
            >
              <MoreHorizontal aria-hidden="true" />
            </Button>
          }
        />
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onClick={onEdit}>Edit</DropdownMenuItem>
          {category.parentId === null && (
            <DropdownMenuItem onClick={onAddChild}>
              Add subcategory
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={onToggleHidden}>
            {category.hidden ? "Show in the shop" : "Hide from the shop"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            disabled={!empty}
            onClick={onDelete}
          >
            {empty ? "Delete" : "Delete (not empty)"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

export function CategoriesPage() {
  const list = useResource<AdminCategoriesResponse>(LIST)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [removing, setRemoving] = useState<AdminCategory | null>(null)
  const [working, setWorking] = useState(false)
  const categories = list.data?.categories
  const roots = categories?.filter((c) => c.parentId === null) ?? []

  async function run(action: () => Promise<AdminCategoriesResponse>) {
    setWorking(true)
    try {
      keep(await action())
      return true
    } catch (error) {
      notifyError("That didn't work", error)
      return false
    } finally {
      setWorking(false)
    }
  }

  function move(category: AdminCategory, direction: -1 | 1) {
    const group = (categories ?? [])
      .filter((c) => c.parentId === category.parentId)
      .map((c) => c.id)
    const from = group.indexOf(category.id)
    const to = from + direction
    if (to < 0 || to >= group.length) return
    group.splice(to, 0, group.splice(from, 1)[0] as string)
    const body: ReorderCategoriesRequest = {
      parentId: category.parentId,
      ids: group,
    }
    void run(() => put<AdminCategoriesResponse>(`${LIST}/order`, body)).then(
      (ok) =>
        ok &&
        announce(`${category.name} moved ${direction < 0 ? "up" : "down"}`)
    )
  }

  async function toggleHidden(category: AdminCategory) {
    const hidden = !category.hidden
    const ok = await run(() =>
      patch<AdminCategoriesResponse>(`${LIST}/${category.id}`, { hidden })
    )
    if (!ok) return
    notify(
      hidden
        ? `${category.name} hidden from the shop`
        : `${category.name} is back in the shop`,
      {
        action: {
          label: "Undo",
          onClick: () =>
            void run(() =>
              patch<AdminCategoriesResponse>(`${LIST}/${category.id}`, {
                hidden: !hidden,
              })
            ),
        },
      }
    )
  }

  return (
    <Page
      title="Categories"
      count={categories?.length}
      actions={
        <Button onClick={() => setEditing({ mode: "create", parentId: null })}>
          <FolderPlus aria-hidden="true" />
          Add category
        </Button>
      }
    >
      {list.error && !categories ? (
        <ErrorState error={list.error} onRetry={list.reload} />
      ) : !categories ? (
        <ListSkeleton rows={6} />
      ) : categories.length === 0 ? (
        <EmptyState
          icon={FolderTree}
          title="No categories yet"
          description="Add the first one to start organising the shop."
        />
      ) : (
        <>
          <p className="mb-3 text-meta text-muted-foreground">
            Hiding a category takes it, and the ones under it, out of the
            shop&apos;s menu and pages. Its products still show in the full shop
            and in search.
          </p>
          <ListCard label="Categories">
            {categories.map((category) => {
              const siblings = categories.filter(
                (c) => c.parentId === category.parentId
              )
              const parentHidden =
                categories.find((c) => c.id === category.parentId)?.hidden ===
                true
              return (
                <ListRow
                  key={category.id}
                  className={cn(category.parentId !== null && "pl-10")}
                  title={category.name}
                  meta={[
                    `/shop/${category.slug}`,
                    `${category.productCount} ${category.productCount === 1 ? "product" : "products"}`,
                    category.childCount > 0
                      ? `${category.childCount} ${category.childCount === 1 ? "subcategory" : "subcategories"}`
                      : null,
                  ]}
                  trailing={
                    category.hidden ? (
                      <Badge variant="secondary">Hidden</Badge>
                    ) : parentHidden ? (
                      <Badge variant="secondary">Hidden by parent</Badge>
                    ) : null
                  }
                  actions={
                    <RowActions
                      category={category}
                      first={siblings[0]?.id === category.id}
                      last={siblings.at(-1)?.id === category.id}
                      disabled={working}
                      onMove={(direction) => move(category, direction)}
                      onEdit={() => setEditing({ mode: "edit", category })}
                      onAddChild={() =>
                        setEditing({ mode: "create", parentId: category.id })
                      }
                      onToggleHidden={() => void toggleHidden(category)}
                      onDelete={() => setRemoving(category)}
                    />
                  }
                />
              )
            })}
          </ListCard>
        </>
      )}

      <CategoryDialog
        editing={editing}
        roots={roots}
        onClose={() => setEditing(null)}
      />

      <AlertDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete category</AlertDialogTitle>
            <AlertDialogDescription>
              {removing?.name} will be removed. Its web address /shop/
              {removing?.slug} stops working. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const target = removing
                setRemoving(null)
                if (target)
                  void run(() =>
                    del<AdminCategoriesResponse>(`${LIST}/${target.id}`)
                  ).then((ok) => ok && notify(`${target.name} deleted`))
              }}
            >
              Delete category
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  )
}
