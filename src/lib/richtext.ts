// Lightly formatted text: a small, strict subset of Markdown.
//
//   # Heading          - list item          1. numbered item
//   **bold**           *italic*             a blank line ends a paragraph
//   Two spaces before a list item indent it one level.
//
// It is stored as plain text and turned into blocks for display. Nothing here ever produces
// HTML, so pasted web content cannot bring markup or scripts into the app.

export type Span = { text: string; bold: boolean; italic: boolean }

export type Block =
  | { kind: 'heading'; spans: Span[] }
  | { kind: 'paragraph'; lines: Span[][] }
  | { kind: 'list'; ordered: boolean; items: { spans: Span[]; level: number }[] }

/** How deep a list can be indented. */
export const MAX_LEVEL = 3

// Stands in for an escaped asterisk (\*) while the markers are being matched.
const LITERAL_STAR = '\u0000'

// A marker pair only counts when it hugs its text: "2 * 3 * 4" stays as typed.
const BOLD_OR_ITALIC = /\*\*(\S(?:.*?\S)?)\*\*|\*(\S(?:.*?\S)?)\*/g
const ITALIC = /\*(\S(?:.*?\S)?)\*/g

function spansOf(text: string, bold: boolean): Span[] {
  const spans: Span[] = []
  const add = (part: string, italic: boolean) => {
    if (part) spans.push({ text: part.replaceAll(LITERAL_STAR, '*'), bold, italic })
  }
  let done = 0
  for (const match of text.matchAll(bold ? ITALIC : BOLD_OR_ITALIC)) {
    add(text.slice(done, match.index), false)
    if (!bold && match[1] !== undefined) spans.push(...spansOf(match[1], true))
    else add(bold ? match[1] : match[2], true)
    done = match.index + match[0].length
  }
  add(text.slice(done), false)
  return spans
}

export const parseSpans = (line: string) => spansOf(line.replaceAll('\\*', LITERAL_STAR), false)

export function parseMarked(text: string): Block[] {
  const blocks: Block[] = []
  let open: Block | null = null

  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) {
      open = null
      continue
    }

    const heading = /^#{1,6}\s+(.+)$/.exec(line)
    if (heading) {
      blocks.push({ kind: 'heading', spans: parseSpans(heading[1]) })
      open = null
      continue
    }

    const bullet = /^[-*•·▪◦–]\s+(.+)$/.exec(line)
    const numbered = /^\d{1,3}[.)]\s+(.+)$/.exec(line)
    const item = bullet ?? numbered
    if (item) {
      const ordered = !bullet
      if (open?.kind !== 'list' || open.ordered !== ordered) {
        open = { kind: 'list', ordered, items: [] }
        blocks.push(open)
      }
      const indent = raw.match(/^\s*/)![0].replaceAll('\t', '  ').length
      open.items.push({ spans: parseSpans(item[1]), level: Math.min(MAX_LEVEL, indent >> 1) })
      continue
    }

    if (open?.kind !== 'paragraph') {
      open = { kind: 'paragraph', lines: [] }
      blocks.push(open)
    }
    open.lines.push(parseSpans(line))
  }
  return blocks
}

// Converting pasted HTML

const IGNORED =
  'SCRIPT STYLE NOSCRIPT TEMPLATE HEAD TITLE META LINK SVG IFRAME OBJECT IMG VIDEO AUDIO CANVAS BUTTON INPUT SELECT TEXTAREA'.split(
    ' ',
  )
const BLOCK_TAGS =
  'P DIV SECTION ARTICLE HEADER FOOTER MAIN ASIDE BLOCKQUOTE PRE TABLE TR UL OL LI DL DT DD FIGURE H1 H2 H3 H4 H5 H6'.split(
    ' ',
  )
const BLOCK_SELECTOR = [...BLOCK_TAGS, 'BR'].join(',')

function isBold(element: Element): boolean {
  const weight = (element as HTMLElement).style?.fontWeight ?? ''
  // Some editors wrap everything in <b style="font-weight: normal">.
  if (weight === 'normal' || weight === '400') return false
  return ['B', 'STRONG', 'U'].includes(element.tagName) || weight === 'bold' || Number(weight) >= 600
}

function wrap(text: string, marker: string): string {
  const core = text.trim()
  if (!core) return text
  const [lead, trail] = [text.match(/^\s*/)![0], text.match(/\s*$/)![0]]
  return `${lead}${marker}${core}${marker}${trail}`
}

/**
 * Turns HTML from the clipboard into lightly formatted text, keeping headings, lists, bold
 * and italic and dropping everything else: scripts, styles, images, links' addresses.
 */
export function htmlToMarked(html: string): string {
  // A document made by DOMParser is inert: its scripts never run and its images never load.
  const body = new DOMParser().parseFromString(html, 'text/html').body
  const lines: string[] = [] // an empty string marks a paragraph break
  let current = ''
  let boldDepth = 0
  let italicDepth = 0

  const endLine = () => {
    const text = current.replace(/\s+/g, ' ').trim()
    if (text) lines.push(text)
    current = ''
  }
  const endParagraph = () => {
    endLine()
    if (lines.length && lines.at(-1) !== '') lines.push('')
  }
  const children = (element: Element) => element.childNodes.forEach(walk)

  let listDepth = 0

  function list(element: Element) {
    endParagraph()
    const start = lines.length
    const indent = '  '.repeat(Math.min(MAX_LEVEL, listDepth))
    listDepth += 1
    let number = 0
    for (const child of element.children) {
      if (child.tagName !== 'LI') continue
      number += 1
      const first = lines.length
      children(child)
      endLine()
      const at = lines.findIndex((line, index) => index >= first && line !== '')
      if (at !== -1)
        lines[at] = `${indent}${element.tagName === 'OL' ? `${number}.` : '-'} ${lines[at]}`
    }
    listDepth -= 1
    // A list is one block: no blank lines inside it, one after it.
    lines.push(...lines.splice(start).filter(Boolean), '')
  }

  function walk(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      current += (node.textContent ?? '').replaceAll('*', '\\*')
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const element = node as Element
    const tag = element.tagName

    if (IGNORED.includes(tag)) return
    if (tag === 'BR') return endLine()
    if (tag === 'UL' || tag === 'OL') return list(element)
    if (/^H[1-6]$/.test(tag)) {
      endParagraph()
      const title = (element.textContent ?? '').replace(/\s+/g, ' ').trim()
      if (title) lines.push(`# ${title.replaceAll('*', '\\*')}`, '')
      return
    }
    if (BLOCK_TAGS.includes(tag)) {
      endParagraph()
      children(element)
      endParagraph()
      return
    }

    // An inline element. Markers go round its text unless it wraps whole blocks.
    const bold = isBold(element)
    const italic = tag === 'I' || tag === 'EM'
    const marker = bold && !boldDepth ? '**' : italic && !italicDepth ? '*' : ''
    if (!marker || element.querySelector(BLOCK_SELECTOR)) return children(element)

    const before = current
    current = ''
    if (bold) boldDepth += 1
    else italicDepth += 1
    children(element)
    if (bold) boldDepth -= 1
    else italicDepth -= 1
    current = before + wrap(current, marker)
  }

  children(body)
  endLine()
  return lines.join('\n').trim()
}
