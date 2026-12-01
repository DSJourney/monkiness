type Cell = string | number | null

function cell(value: Cell): string {
  let text = value === null ? '' : String(value)
  // A spreadsheet runs cells starting with these as formulas; pasted notes must stay text.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/**
 * RFC 4180 CSV: comma-separated, CRLF line ends, quotes doubled inside quoted cells.
 * Starts with a byte-order mark, without which Excel misreads accented characters.
 */
export const toCsv = (headers: string[], rows: Cell[][]): string =>
  '\uFEFF' + [headers, ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
