// @vitest-environment happy-dom
import { expect, test } from 'vitest'
import { htmlToMarked, parseMarked, parseSpans } from './richtext'

const plain = (text: string) => ({ text, bold: false, italic: false })
const bold = (text: string) => ({ text, bold: true, italic: false })
const italic = (text: string) => ({ text, bold: false, italic: true })
const item = (text: string, level = 0) => ({ spans: [plain(text)], level })

test('marks bold and italic runs inside a line', () => {
  expect(parseSpans('We need **SQL** and *some* Python')).toEqual([
    plain('We need '),
    bold('SQL'),
    plain(' and '),
    italic('some'),
    plain(' Python'),
  ])
})

test('italic inside bold keeps both', () => {
  expect(parseSpans('**very *much* so**')).toEqual([
    bold('very '),
    { text: 'much', bold: true, italic: true },
    bold(' so'),
  ])
})

test('asterisks that do not hug text, or are escaped, stay as typed', () => {
  expect(parseSpans('2 * 3 * 4')).toEqual([plain('2 * 3 * 4')])
  expect(parseSpans('rated 5\\* by staff\\*')).toEqual([plain('rated 5* by staff*')])
  expect(parseSpans('an unclosed **marker')).toEqual([plain('an unclosed **marker')])
})

test('groups lines into headings, paragraphs and lists', () => {
  const blocks = parseMarked(
    ['# About the role', 'First line', 'second line', '', '- SQL', '- Python', '1. Apply', '2. Interview'].join(
      '\n',
    ),
  )
  expect(blocks).toEqual([
    { kind: 'heading', spans: [plain('About the role')] },
    { kind: 'paragraph', lines: [[plain('First line')], [plain('second line')]] },
    { kind: 'list', ordered: false, items: [item('SQL'), item('Python')] },
    { kind: 'list', ordered: true, items: [item('Apply'), item('Interview')] },
  ])
})

test('accepts the bullet characters postings are pasted with', () => {
  const blocks = parseMarked('• one\n· two\n* three')
  expect(blocks).toEqual([
    { kind: 'list', ordered: false, items: [item('one'), item('two'), item('three')] },
  ])
})

test('a blank line separates two paragraphs', () => {
  expect(parseMarked('one\n\n\ntwo')).toHaveLength(2)
})

test('converts pasted HTML, keeping headings, lists, bold and italic', () => {
  const html = `
    <h2>About the role</h2>
    <p>You will lead a <strong>team of six</strong> and report to the <em>head of data</em>.</p>
    <ul><li>5+ years of <b>SQL</b></li><li>Stakeholder management</li></ul>
    <ol><li>Apply</li><li>Interview</li></ol>`
  expect(htmlToMarked(html)).toBe(
    [
      '# About the role',
      '',
      'You will lead a **team of six** and report to the *head of data*.',
      '',
      '- 5+ years of **SQL**',
      '- Stakeholder management',
      '',
      '1. Apply',
      '2. Interview',
    ].join('\n'),
  )
})

test('drops scripts, styles, images and event handlers', () => {
  const html = `
    <style>p { color: red }</style><script>alert(1)</script>
    <p onclick="alert(2)">Safe text <img src="x" onerror="alert(3)"> here</p>
    <a href="javascript:alert(4)">Apply now</a>`
  expect(htmlToMarked(html)).toBe('Safe text here\n\nApply now')
})

test('line breaks and nested containers become separate lines', () => {
  expect(htmlToMarked('<div><div>Line one<br>Line two</div><div>Next block</div></div>')).toBe(
    'Line one\nLine two\n\nNext block',
  )
})

test('reads bold from inline styles and ignores an all-enclosing normal-weight <b>', () => {
  const html = `<b style="font-weight:normal"><p><span style="font-weight:700">Requirements</span></p><p>Plain</p></b>`
  expect(htmlToMarked(html)).toBe('**Requirements**\n\nPlain')
})

test('escapes asterisks in pasted text so they are not read as formatting', () => {
  const marked = htmlToMarked('<p>Rated 5* by *staff*</p>')
  expect(marked).toBe('Rated 5\\* by \\*staff\\*')
  expect(parseSpans(marked)).toEqual([plain('Rated 5* by *staff*')])
})

test('keeps marker spacing tidy when the bold element includes its surrounding spaces', () => {
  expect(htmlToMarked('<p>Know<b> SQL </b>well</p>')).toBe('Know **SQL** well')
})

test('a nested list stays one list and keeps its depth', () => {
  const marked = htmlToMarked('<ul><li>Data<ul><li>SQL</li></ul></li><li>People</li></ul>')
  expect(marked).toBe('- Data\n  - SQL\n- People')
  expect(parseMarked(marked)).toEqual([
    { kind: 'list', ordered: false, items: [item('Data'), item('SQL', 1), item('People')] },
  ])
})

test('indentation sets the level of a list item, up to three deep', () => {
  const [list] = parseMarked('- a\n  - b\n    - c\n          - d')
  expect(list).toMatchObject({ items: [{ level: 0 }, { level: 1 }, { level: 2 }, { level: 3 }] })
})
