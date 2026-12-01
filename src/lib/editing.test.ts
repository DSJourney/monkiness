import { expect, test } from 'vitest'
import { continueList, indentList, shortcut, toggleMark, type Editing } from './editing'

/** Writes a selection as [ ]: "a [b] c" selects b, and "a []c" is a caret before c. */
function at(marked: string): Editing {
  const start = marked.indexOf('[')
  const end = marked.indexOf(']') - 1
  return { value: marked.replace('[', '').replace(']', ''), start, end }
}

function show({ value, start, end }: Editing): string {
  return `${value.slice(0, start)}[${value.slice(start, end)}]${value.slice(end)}`
}

test('bold wraps the selected words and keeps them selected', () => {
  expect(show(toggleMark(at('Strong [SQL] skills'), '**'))).toBe('Strong **[SQL]** skills')
})

test('pressing bold again removes it', () => {
  const once = toggleMark(at('Strong [SQL] skills'), '**')
  expect(show(toggleMark(once, '**'))).toBe('Strong [SQL] skills')
})

test('italic is separate from bold', () => {
  expect(show(toggleMark(at('some [plain] text'), '*'))).toBe('some *[plain]* text')
  // Italic inside bold adds a mark; it does not strip the bold ones.
  expect(show(toggleMark(at('**[very]**'), '*'))).toBe('***[very]***')
  expect(show(toggleMark(at('***[very]***'), '*'))).toBe('**[very]**')
})

test('with nothing selected the marks are typed and the caret sits between them', () => {
  expect(show(toggleMark(at('note: []'), '**'))).toBe('note: **[]**')
})

test('marks hug the words when the selection includes spaces', () => {
  expect(toggleMark(at('know[ SQL ]well'), '**').value).toBe('know **SQL** well')
})

test('several lines are each marked after their list or heading mark', () => {
  const result = toggleMark(at('[# Title\n- one\n\n  2. two]'), '**')
  expect(result.value).toBe('# **Title**\n- **one**\n\n  2. **two**')
})

test('Tab indents list items and Shift+Tab brings them back', () => {
  const indented = indentList(at('- a\n- b[]\n- c'), false)!
  expect(show(indented)).toBe('- a\n  - b[]\n- c')
  expect(show(indentList(indented, true)!)).toBe('- a\n- b[]\n- c')
})

test('Tab indents every list item in a selection and leaves other lines alone', () => {
  expect(indentList(at('[- a\ntext\n1. b]'), false)!.value).toBe('  - a\ntext\n  1. b')
})

test('a list item is not indented beyond the deepest level', () => {
  expect(indentList(at('      - deep[]'), false)!.value).toBe('      - deep')
})

test('Tab outside a list is left to the browser', () => {
  expect(indentList(at('plain[] text'), false)).toBeNull()
})

test('Return in a list item starts the next one at the same level', () => {
  expect(show(continueList(at('- a\n  - b[]')!)!)).toBe('- a\n  - b\n  - []')
  expect(show(continueList(at('3. third[]'))!)).toBe('3. third\n4. []')
})

test('Return on an empty list item ends the list', () => {
  expect(show(continueList(at('- a\n- []'))!)).toBe('- a\n[]')
})

test('Return elsewhere is left to the browser', () => {
  expect(continueList(at('plain[]'))).toBeNull()
  expect(continueList(at('- [selected]'))).toBeNull()
})

test('keys map to their edits', () => {
  const state = at('- [one]')
  expect(shortcut({ key: 'b', meta: true, shift: false }, state)?.value).toBe('- **one**')
  expect(shortcut({ key: 'I', meta: true, shift: false }, state)?.value).toBe('- *one*')
  expect(shortcut({ key: 'Tab', meta: false, shift: false }, state)?.value).toBe('  - one')
  expect(shortcut({ key: 'Tab', meta: false, shift: true }, at('  - [one]'))?.value).toBe('- one')
  expect(shortcut({ key: 'a', meta: true, shift: false }, state)).toBeNull()
  expect(shortcut({ key: 'Enter', meta: false, shift: true }, at('- a[]'))).toBeNull()
})
