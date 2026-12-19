// Stable keys for a list that has no ids: the text, plus how many times that
// text appeared before it. Two equal lines still get different keys, and a
// line keeps its key when others around it change.
export function keyed<T>(items: T[], text: (item: T) => string) {
  const seen = new Map<string, number>()
  return items.map((item) => {
    const label = text(item)
    const count = seen.get(label) ?? 0
    seen.set(label, count + 1)
    return { key: `${label}#${count}`, item }
  })
}
