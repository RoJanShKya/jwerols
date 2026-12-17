import { useRef, useState } from "react"
import { Search } from "lucide-react"
import { LIMITS } from "@shared/api"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cleanQuery, searchPath } from "@/lib/catalogue"
import { rememberSearch } from "@/lib/search"
import { navigate } from "@/lib/route"

// The search box at the top of the results page, so the words can be changed
// without going back. Enter or the button searches. Put `key={q}` on it so it
// shows the new words after Back or Forward.
export function SearchForm({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial)
  const input = useRef<HTMLInputElement>(null)
  return (
    <form
      role="search"
      className="mt-4 flex max-w-xl gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        const q = cleanQuery(value)
        // Nothing typed: keep the cursor where the words go.
        if (!q) return input.current?.focus()
        rememberSearch(q)
        navigate(searchPath(q))
      }}
    >
      <Input
        ref={input}
        type="search"
        name="q"
        aria-label="Search products"
        placeholder="Search products"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={LIMITS.searchText}
        className="h-11 md:h-10"
      />
      <Button type="submit" className="h-11 shrink-0 md:h-10">
        <Search aria-hidden="true" />
        Search
      </Button>
    </form>
  )
}
