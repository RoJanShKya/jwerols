import { LIMITS } from "../shared/api"

// Turns what someone typed into search words, and the words into SQL.
//
// The catalogue is small (hundreds, maybe a few thousand products), so a
// plain LIKE over a handful of columns is fast and needs no extra index to
// keep in step. If it ever grows past roughly 5,000 products, move to an FTS5
// table (docs/BACKEND_CLOUDFLARE.md, "Full-text search with FTS5").
//
// Letters include their combining marks (\p{M}): without them a word in
// Devanagari, whose vowel signs are marks, would fall apart into single letters.
//
// Safety: words are cut out of the text with a letters-and-digits pattern, so
// they can't hold SQL, `%`, `_` or `\`. They are still passed as bound
// parameters, never joined into the SQL text.

const STOPWORDS = new Set(["an", "and", "for", "in", "of", "the", "to", "with"])

// Spellings people use for what the shop writes another way.
const ALIASES: Record<string, string> = {
  jewelry: "jewellery",
  jewelery: "jewellery",
}

// D1 refuses a LIKE pattern over 50 bytes. The longest pattern built here is
// "% " + word + "%", so a word may use at most 47 bytes; keep a margin.
const MAX_WORD_BYTES = 44
const encoder = new TextEncoder()

function clip(word: string) {
  let out = word
  while (encoder.encode(out).length > MAX_WORD_BYTES) out = out.slice(0, -1)
  return out
}

// "Gold Earrings!" -> ["gold", "earring"]. Lower case, no stopwords or
// repeats, a trailing plural "s" dropped (the match is a substring, so
// "earring" still finds "earrings"; "this", "plus" and "glass" are left
// alone), at most LIMITS.searchTerms words.
export function parseTerms(text: string): string[] {
  const words = text
    .normalize("NFKC")
    .toLowerCase()
    .match(/[\p{L}\p{M}\p{N}]+/gu)
  const terms = new Set<string>()
  for (const raw of words ?? []) {
    let word = ALIASES[raw] ?? raw
    if (word.length > 3 && /[^s]s$/.test(word) && !/(us|is)$/.test(word))
      word = word.slice(0, -1)
    word = clip(word)
    // One letter would match nearly everything.
    if (word.length < 2 || STOPWORDS.has(word)) continue
    terms.add(word)
    if (terms.size === LIMITS.searchTerms) break
  }
  return [...terms]
}

// The joins the search below reads (category and its parent, by name).
export const SEARCH_JOINS = `LEFT JOIN categories pcat ON pcat.id = p.category_id
    AND pcat.hidden_at IS NULL
  LEFT JOIN categories ppar ON ppar.id = pcat.parent_id AND ppar.hidden_at IS NULL`

// The admin's search also matches the names of hidden categories.
export const ADMIN_SEARCH_JOINS = `LEFT JOIN categories pcat ON pcat.id = p.category_id
  LEFT JOIN categories ppar ON ppar.id = pcat.parent_id`

export type Search = {
  // Every word must appear somewhere in the product.
  where: string
  whereParams: string[]
  // A number, higher for a better match: a word at the start of the name
  // beats one inside it, which beats the category, material, colour or code,
  // which beats the description.
  score: string
  scoreParams: string[]
}

export function buildSearch(terms: string[]): Search {
  // Nothing searchable (only one-letter words, say): match nothing.
  if (terms.length === 0)
    return {
      where: "0 = 1",
      whereParams: [],
      // Not a bare 0: SQLite reads ORDER BY 0 as a column number.
      score: "(0 + 0)",
      scoreParams: [],
    }

  const where: string[] = []
  const whereParams: string[] = []
  const score: string[] = []
  const scoreParams: string[] = []
  for (const term of terms) {
    const inside = `%${term}%`
    where.push(
      `(p.name LIKE ? OR p.sku LIKE ? OR p.material LIKE ? OR p.color LIKE ?
        OR pcat.name LIKE ? OR ppar.name LIKE ? OR p.description LIKE ?)`
    )
    whereParams.push(inside, inside, inside, inside, inside, inside, inside)
    score.push(
      `CASE WHEN p.name LIKE ? OR p.name LIKE ? THEN 10
            WHEN p.name LIKE ? THEN 6
            WHEN pcat.name LIKE ? OR ppar.name LIKE ? OR p.material LIKE ?
              OR p.color LIKE ? OR p.sku LIKE ? THEN 3
            ELSE 1 END`
    )
    scoreParams.push(
      `${term}%`,
      `% ${term}%`,
      inside,
      inside,
      inside,
      inside,
      inside,
      inside
    )
  }
  return {
    where: where.join(" AND "),
    whereParams,
    score: `(${score.join(" + ")})`,
    scoreParams,
  }
}
