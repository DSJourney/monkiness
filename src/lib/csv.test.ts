import { expect, test } from 'vitest'
import { toCsv } from './csv'

const BOM = '\uFEFF'

test('starts with a byte-order mark, then a header row and data rows with CRLF line ends', () => {
  expect(toCsv(['Company', 'Role'], [['Acme', 'Analyst']])).toBe(BOM + 'Company,Role\r\nAcme,Analyst\r\n')
})

test('quotes cells containing commas, quotes or line breaks', () => {
  expect(toCsv(['a'], [['x, y'], ['say "hi"'], ['line 1\nline 2']])).toBe(
    BOM + 'a\r\n"x, y"\r\n"say ""hi"""\r\n"line 1\nline 2"\r\n',
  )
})

test('writes null as an empty cell and numbers as they are', () => {
  expect(toCsv(['a', 'b'], [[null, 3]])).toBe(BOM + 'a,b\r\n,3\r\n')
})

test('neutralises cells a spreadsheet would run as a formula', () => {
  expect(toCsv(['a'], [['=SUM(A1)'], ['+1'], ['-5%'], ['@x']])).toBe(
    BOM + "a\r\n'=SUM(A1)\r\n'+1\r\n'-5%\r\n'@x\r\n",
  )
})
