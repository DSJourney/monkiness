// Makes text pulled out of a PDF easier to read, without a model and without changing a
// single word. It only adds structure: heading marks, list marks, blank lines, and it
// rejoins lines that the page width broke in two. Running it twice changes nothing more.

const BULLET = /^[•·▪◦●○■▸►➢✓–—]\s*/
const LIST_ITEM = /^(-\s|\d{1,3}[.)]\s)/
/** Lines shorter than this were ended by their author, not by the edge of the page. */
const WRAPPED_LENGTH = 40

/** A short line with letters and no lower-case ones: how CVs usually set section titles. */
function isHeading(line: string): boolean {
  if (LIST_ITEM.test(line.trimStart())) return false // "- SQL" is an item, not a title
  const letters = line.match(/\p{L}/gu) ?? []
  return letters.length >= 3 && line.length <= 48 && !/\p{Ll}/u.test(line) && !/[.,;]$/.test(line)
}

const openParens = (line: string) =>
  (line.match(/\(/g) ?? []).length - (line.match(/\)/g) ?? []).length

/** Whether `next` reads as the rest of `line`, cut off by the edge of the page. */
function continues(line: string, next: string): boolean {
  if (LIST_ITEM.test(next.trimStart()) || next.startsWith('#') || isHeading(next)) return false
  // A line the page cut short is a long one, and what follows is not an entry of its own.
  const midSentence =
    /^\p{Ll}/u.test(next) && line.length >= WRAPPED_LENGTH && !/^[^:]{1,30}:\s/.test(next)
  return (
    midSentence ||
    next.startsWith('(') || // a trailing aside: "(April 2020)"
    /[–—,&/]$/.test(line) || // ends on a connector
    openParens(line) > 0 // a bracket still open
  )
}

export function tidyText(text: string): string {
  const lines = text.split('\n').map((raw) => {
    const line = raw.replace(/\s+/g, ' ').trim().replace(BULLET, '- ')
    // A list item keeps the indentation that sets its level.
    const indent = LIST_ITEM.test(line) ? raw.match(/^\s*/)![0].replaceAll('\t', '  ') : ''
    return indent + line
  })

  const out: string[] = []
  for (const line of lines) {
    const previous = out.at(-1)
    if (!line) {
      if (previous) out.push('')
    } else if (line.startsWith('#') || isHeading(line)) {
      if (previous) out.push('')
      out.push(line.startsWith('#') ? line : `# ${line}`)
    } else if (previous && !previous.startsWith('#') && continues(previous, line)) {
      out[out.length - 1] = `${previous} ${line}`
    } else {
      out.push(line)
    }
  }
  return out.join('\n').trim()
}

/** The words of a text, in order: what tidying must leave untouched. */
export const wordsOf = (text: string) => text.match(/[\p{L}\p{N}]+/gu) ?? []
