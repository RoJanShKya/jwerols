// A small CSV reader and writer (RFC 4180): quoted cells, "" for a quote,
// commas and new lines inside quotes, CRLF or LF. No library needed.

/** The rows of a CSV text, or why it can't be read. Blank lines are skipped. */
export function parseCsv(
  input: string
): { rows: string[][] } | { error: string } {
  const text = input.replace(/^\uFEFF/, "")
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  let wasQuoted = false

  const endCell = () => {
    row.push(cell)
    cell = ""
    wasQuoted = false
  }
  const endRow = () => {
    endCell()
    if (row.length > 1 || row[0] !== "" || wasQuoted) rows.push(row)
    row = []
  }

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i++
        } else quoted = false
      } else cell += ch
    } else if (ch === '"' && cell === "") {
      quoted = true
      wasQuoted = true
    } else if (ch === ",") endCell()
    else if (ch === "\n") endRow()
    else if (ch === "\r") {
      if (text[i + 1] === "\n") i++
      endRow()
    } else cell += ch
  }
  if (quoted) return { error: "A quoted cell is never closed." }
  if (cell !== "" || row.length > 0) endRow()
  return { rows }
}

// A cell that starts with one of these is run as a formula by spreadsheet
// programs, so a product named "=HYPERLINK(...)" could act on an admin's
// computer. Exports put a quote in front; imports take it off again.
const FORMULA = /^[=+\-@\t\r]/

/** One cell of an export, safe to open in a spreadsheet. */
export function csvCell(value: string | number | null): string {
  let text = value === null ? "" : String(value)
  if (FORMULA.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** Undoes what csvCell added to a cell that looked like a formula. */
export function readCell(value: string): string {
  const text = value.trim()
  return text.startsWith("'") && FORMULA.test(text.slice(1))
    ? text.slice(1)
    : text
}

export function toCsv(rows: (string | number | null)[][]): string {
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n"
}
