// Keyboard shortcuts for the plain-text editors: bold, italic, indenting list items and
// carrying a list on to the next line. Each function takes the text and the selection and
// returns what they should become, or null to leave the key to the browser.

import { MAX_LEVEL } from './richtext'

export type Editing = { value: string; start: number; end: number }

const LIST_LINE = /^(\s*)(-|\d{1,3}[.)])\s+/
// What comes before the words on a line: indentation, then a heading or list mark.
const LINE_PREFIX = /^\s*(?:#{1,6}\s+|[-•]\s+|\d{1,3}[.)]\s+)?/
const INDENT = '  '

/** Wraps the selection in a marker (`**` or `*`), or removes the marker if it is there. */
export function toggleMark({ value, start, end }: Editing, marker: '**' | '*'): Editing {
  const selected = value.slice(start, end)
  const size = marker.length
  const marked = (text: string, at: number) =>
    text.startsWith(marker, at) && (size === 2 || text[at + 1] !== '*' || text[at + 2] === '*')

  // Already marked just outside the selection: take the marks away.
  if (
    start >= size &&
    marked(value, start - size) &&
    marked(value, end) &&
    (size === 2 || value[start - 2] !== '*' || value[start - 3] === '*')
  ) {
    const without = value.slice(0, start - size) + selected + value.slice(end + size)
    return { value: without, start: start - size, end: end - size }
  }

  if (!selected) {
    const empty = value.slice(0, start) + marker + marker + value.slice(end)
    return { value: empty, start: start + size, end: start + size }
  }

  // Marks must hug the words, and cannot span lines, so each line is wrapped on its own.
  const wrapped = selected
    .split('\n')
    .map((line, index) => {
      const prefix = index === 0 && start > value.lastIndexOf('\n', start - 1) + 1 ? '' : LINE_PREFIX.exec(line)![0]
      const body = line.slice(prefix.length)
      const core = body.trim()
      if (!core) return line
      const lead = body.slice(0, body.indexOf(core))
      const trail = body.slice(lead.length + core.length)
      return `${prefix}${lead}${marker}${core}${marker}${trail}`
    })
    .join('\n')
  const single = !selected.includes('\n')
  return {
    value: value.slice(0, start) + wrapped + value.slice(end),
    // One line: keep the same words selected, so the shortcut toggles. Several: select them all.
    start: single ? start + wrapped.indexOf(marker) + size : start,
    end: single ? start + wrapped.lastIndexOf(marker) : start + wrapped.length,
  }
}

/**
 * Indents (or outdents) the list items the selection touches by one level.
 * Returns null when it touches none, so Tab keeps moving between controls as usual.
 */
export function indentList({ value, start, end }: Editing, outdent: boolean): Editing | null {
  const from = value.lastIndexOf('\n', start - 1) + 1
  const to = value.indexOf('\n', end) === -1 ? value.length : value.indexOf('\n', end)
  const lines = value.slice(from, to).split('\n')
  if (!lines.some((line) => LIST_LINE.test(line))) return null

  let first = 0
  let total = 0
  const changed = lines.map((line, index) => {
    const indent = LIST_LINE.exec(line)?.[1]
    if (indent === undefined) return line
    let next = line
    if (outdent) next = line.replace(/^ {1,2}/, '')
    else if (indent.length < MAX_LEVEL * INDENT.length) next = INDENT + line
    const delta = next.length - line.length
    if (index === 0) first = delta
    total += delta
    return next
  })
  return {
    value: value.slice(0, from) + changed.join('\n') + value.slice(to),
    start: Math.max(from, start + first),
    end: end + total,
  }
}

/**
 * Return inside a list item starts the next item; on an empty item it ends the list.
 * Returns null anywhere else.
 */
export function continueList({ value, start, end }: Editing): Editing | null {
  if (start !== end) return null
  const from = value.lastIndexOf('\n', start - 1) + 1
  const line = value.slice(from, start)
  const item = LIST_LINE.exec(line)
  if (!item) return null

  if (line.length === item[0].length) {
    // An item with nothing in it: the list is over.
    return { value: value.slice(0, from) + value.slice(start), start: from, end: from }
  }
  const number = Number.parseInt(item[2])
  const mark = Number.isNaN(number) ? '-' : `${number + 1}${item[2].at(-1)}`
  const inserted = `\n${item[1]}${mark} `
  const at = start + inserted.length
  return { value: value.slice(0, start) + inserted + value.slice(start), start: at, end: at }
}

/** The edit a key press asks for, if it is one of the shortcuts. */
export function shortcut(
  key: { key: string; meta: boolean; shift: boolean },
  state: Editing,
): Editing | null {
  if (key.meta && key.key.toLowerCase() === 'b') return toggleMark(state, '**')
  if (key.meta && key.key.toLowerCase() === 'i') return toggleMark(state, '*')
  if (key.meta) return null
  if (key.key === 'Tab') return indentList(state, key.shift)
  if (key.key === 'Enter' && !key.shift) return continueList(state)
  return null
}
