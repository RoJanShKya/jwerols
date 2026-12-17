import { Fragment, useRef, useState, type RefObject } from "react"
import { Command as Cmdk } from "cmdk"
import { Clock, LayoutGrid, Search, Trash2, X } from "lucide-react"
import {
  LIMITS,
  type CategoriesResponse,
  type ProductCard,
  type SuggestResponse,
} from "@shared/api"

import { Button } from "@/components/ui/button"
import { Command, CommandGroup, CommandList } from "@/components/ui/command"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Kbd } from "@/components/ui/kbd"
import { cleanQuery, formatNpr, searchPath, shopPath } from "@/lib/catalogue"
import { useLatest, useResource } from "@/lib/resource"
import { navigate } from "@/lib/route"
import {
  forgetSearches,
  rememberSearch,
  useDebounced,
  useRecentSearches,
} from "@/lib/search"
import { cn } from "@/lib/utils"

// The search box: opens over any page (header button, "/" or Ctrl/⌘ K), shows
// the best few matches while you type and goes to the full results page on
// Enter. The first row is always "Search for …", so Enter does what people
// expect; the arrow keys pick a suggestion instead. The server ranks the
// matches (/api/search/suggest), so nothing is filtered here.

// Wait for a pause in typing before asking the server.
const TYPING_PAUSE_MS = 180
const MIN_CHARS = 2

const ROW =
  "flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm outline-none select-none data-selected:bg-muted"
const ROW_ICON = "size-4 shrink-0 text-muted-foreground"

// Cuts the text into pieces, marking the ones that are one of the words
// (capital letters ignored). Plain string search, so no pattern to get wrong.
function splitMatches(text: string, terms: string[]) {
  const lower = text.toLowerCase()
  const marked = new Array<boolean>(text.length).fill(false)
  for (const term of terms) {
    for (
      let at = lower.indexOf(term);
      at !== -1;
      at = lower.indexOf(term, at + 1)
    )
      marked.fill(true, at, at + term.length)
  }
  const parts: { text: string; match: boolean }[] = []
  for (let i = 0; i < text.length; i++) {
    const last = parts[parts.length - 1]
    if (last && last.match === marked[i]) last.text += text[i]
    else parts.push({ text: text[i], match: marked[i] })
  }
  return parts
}

// The matched words stand out; the rest is quieter.
function Highlight({ text, terms }: { text: string; terms: string[] }) {
  return splitMatches(text, terms).map((part, index) => (
    <Fragment key={index}>
      {part.match ? (
        <span className="font-medium text-foreground underline decoration-foreground/30 underline-offset-2">
          {part.text}
        </span>
      ) : (
        part.text
      )}
    </Fragment>
  ))
}
const countLabel = (total: number) =>
  `${total} ${total === 1 ? "result" : "results"}`

// What the server says about the words typed so far.
function useSuggestions(q: string) {
  const ready = q.length >= MIN_CHARS
  const settled = useDebounced(q, TYPING_PAUSE_MS)
  const suggest = useResource<SuggestResponse>(
    ready && settled.length >= MIN_CHARS
      ? `/api/search/suggest?q=${encodeURIComponent(settled)}`
      : null
  )
  // Keep the last answer on screen while the next one loads.
  const data = useLatest(suggest.data)
  const pending = ready && (settled !== q || suggest.reloading)
  return {
    ready,
    data,
    pending,
    failed: ready && !pending && !data && suggest.error !== undefined,
  }
}

function SearchField({
  text,
  onText,
  inputRef,
}: {
  text: string
  onText: (text: string) => void
  inputRef: RefObject<HTMLInputElement | null>
}) {
  return (
    <div className="flex items-center gap-1 border-b pr-1 pl-4">
      <Search aria-hidden="true" className={ROW_ICON} />
      <Cmdk.Input
        ref={inputRef}
        value={text}
        onValueChange={onText}
        placeholder="Search products"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={LIMITS.searchText}
        className="h-14 min-w-0 flex-1 bg-transparent px-2 text-base outline-none placeholder:text-muted-foreground md:h-12 md:text-sm"
      />
      <DialogClose
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close search"
            className="size-11 md:size-9"
          />
        }
      >
        <X aria-hidden="true" />
      </DialogClose>
    </div>
  )
}

// Nothing typed yet: the last searches and the shop's sections.
function IdleView({ go }: { go: (to: string) => void }) {
  const recent = useRecentSearches()
  const categories = useResource<CategoriesResponse>("/api/categories")
  const sections = (categories.data?.categories ?? []).filter(
    (c) => c.parentId === null && c.productCount > 0
  )
  return (
    <>
      {recent.length > 0 && (
        <CommandGroup heading="Recent searches">
          {recent.map((item) => (
            <Cmdk.Item
              key={item}
              value={`recent:${item}`}
              onSelect={() => go(searchPath(item))}
              className={ROW}
            >
              <Clock aria-hidden="true" className={ROW_ICON} />
              <span className="truncate">{item}</span>
            </Cmdk.Item>
          ))}
          {/* A row, not a button in the heading: headings are hidden from
              screen readers, and rows work with the arrow keys. */}
          <Cmdk.Item
            value="clear-recent"
            onSelect={forgetSearches}
            className={cn(ROW, "text-muted-foreground")}
          >
            <Trash2 aria-hidden="true" className="size-4 shrink-0" />
            Clear recent searches
          </Cmdk.Item>
        </CommandGroup>
      )}
      {sections.length > 0 && (
        <CommandGroup heading="Browse">
          {sections.map((c) => (
            <Cmdk.Item
              key={c.id}
              value={`browse:${c.slug}`}
              onSelect={() => go(shopPath(c.slug))}
              className={ROW}
            >
              <LayoutGrid aria-hidden="true" className={ROW_ICON} />
              <span className="truncate">{c.name}</span>
            </Cmdk.Item>
          ))}
        </CommandGroup>
      )}
      {recent.length === 0 && sections.length === 0 && (
        <p className="px-3 py-6 text-center text-sm text-muted-foreground">
          Type a few words, like a material, colour or kind of jewellery.
        </p>
      )}
    </>
  )
}

function Price({ product }: { product: ProductCard }) {
  return (
    <>
      {product.salePrice !== null ? (
        <>
          <span className="text-foreground">
            {formatNpr(product.salePrice)}
          </span>{" "}
          <s>{formatNpr(product.price)}</s>
        </>
      ) : (
        formatNpr(product.price)
      )}
      {!product.inStock && " · Sold out"}
    </>
  )
}

function ProductRow({
  product,
  terms,
  onSelect,
}: {
  product: ProductCard
  terms: string[]
  onSelect: () => void
}) {
  return (
    <Cmdk.Item
      value={`product:${product.slug}`}
      onSelect={onSelect}
      className={ROW}
    >
      {product.imageUrl ? (
        <img
          src={product.imageUrl}
          alt=""
          width={40}
          height={50}
          loading="lazy"
          className="h-[50px] w-10 shrink-0 rounded-md bg-muted object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className="h-[50px] w-10 shrink-0 rounded-md bg-muted"
        />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-muted-foreground">
          <Highlight text={product.name} terms={terms} />
        </span>
        <span className="block text-meta text-muted-foreground tabular-nums">
          <Price product={product} />
        </span>
      </span>
    </Cmdk.Item>
  )
}

// Words typed: "Search for …" first, then matching sections and products.
function MatchesView({
  q,
  data,
  pending,
  failed,
  go,
}: {
  q: string
  data: SuggestResponse | undefined
  pending: boolean
  failed: boolean
  go: (to: string) => void
}) {
  return (
    <div className={cn(pending && "opacity-70 transition-opacity")}>
      <Cmdk.Item value="all" onSelect={() => go(searchPath(q))} className={ROW}>
        <Search aria-hidden="true" className={ROW_ICON} />
        <span className="min-w-0 flex-1 truncate">
          Search for <span className="font-medium">“{q}”</span>
        </span>
        {data && !pending && data.total > 0 && (
          <span className="shrink-0 text-meta text-muted-foreground tabular-nums">
            {countLabel(data.total)}
          </span>
        )}
        <Kbd className="max-md:hidden">Enter</Kbd>
      </Cmdk.Item>

      {data && data.categories.length > 0 && (
        <CommandGroup heading="Categories">
          {data.categories.map((c) => (
            <Cmdk.Item
              key={c.slug}
              value={`category:${c.slug}`}
              onSelect={() => go(shopPath(c.slug))}
              className={ROW}
            >
              <LayoutGrid aria-hidden="true" className={ROW_ICON} />
              <span className="truncate">
                <Highlight text={c.name} terms={data.terms} />
              </span>
            </Cmdk.Item>
          ))}
        </CommandGroup>
      )}

      {data && data.products.length > 0 && (
        <CommandGroup heading="Products">
          {data.products.map((product) => (
            <ProductRow
              key={product.id}
              product={product}
              terms={data.terms}
              onSelect={() => go(`/product/${product.slug}`)}
            />
          ))}
        </CommandGroup>
      )}

      {data && !pending && data.total === 0 && (
        <p className="px-3 py-4 text-sm text-muted-foreground">
          Nothing matches “{q}” yet. Check the spelling or try fewer words.
        </p>
      )}
      {failed && (
        <p role="alert" className="px-3 py-4 text-sm text-destructive">
          Couldn't load suggestions. Press Enter to search anyway.
        </p>
      )}
    </div>
  )
}

function SearchPanel({
  onDone,
  inputRef,
}: {
  onDone: (navigated: boolean) => void
  inputRef: RefObject<HTMLInputElement | null>
}) {
  const [text, setText] = useState("")
  const q = cleanQuery(text) ?? ""
  const { ready, data, pending, failed } = useSuggestions(q)

  function go(to: string) {
    if (ready) rememberSearch(q)
    // Let go of focus first: the page moves it to the new heading, but only
    // when it is not still inside this (closing) dialog.
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur()
    onDone(true)
    navigate(to)
  }

  // Said aloud when the answer arrives.
  const status =
    !ready || pending || !data
      ? ""
      : data.total === 0
        ? "No products match."
        : `${countLabel(data.total)}. Use the arrow keys to choose one.`

  return (
    <Command
      shouldFilter={false}
      loop
      label="Search products"
      className="bg-transparent p-0"
    >
      <SearchField text={text} onText={setText} inputRef={inputRef} />
      <p role="status" className="sr-only">
        {status}
      </p>
      <CommandList
        aria-busy={pending}
        className="max-h-[42svh] p-1 sm:max-h-[min(60svh,28rem)]"
      >
        {ready ? (
          <MatchesView
            q={q}
            data={data}
            pending={pending}
            failed={failed}
            go={go}
          />
        ) : (
          <IdleView go={go} />
        )}
      </CommandList>
    </Command>
  )
}

export function SearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  // When a choice takes you to another page, focus must not jump back to the
  // search button: the new page puts it on its heading.
  const navigated = useRef(false)
  // Focus the box the moment the dialog opens, so letters typed right after
  // "/" or the click are not lost.
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) navigated.current = false
        onOpenChange(next)
      }}
    >
      <DialogContent
        sheetOnPhone={false}
        showCloseButton={false}
        initialFocus={inputRef}
        finalFocus={() => !navigated.current}
        className="top-3 max-w-[calc(100%-1.5rem)] translate-y-0 gap-0 overflow-hidden p-0 sm:top-[12vh] sm:max-w-xl"
      >
        <DialogTitle className="sr-only">Search products</DialogTitle>
        <DialogDescription className="sr-only">
          Type to see matching products. Press Enter to see all results, or use
          the arrow keys to choose a suggestion.
        </DialogDescription>
        <SearchPanel
          inputRef={inputRef}
          onDone={(didNavigate) => {
            navigated.current = didNavigate
            onOpenChange(false)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
