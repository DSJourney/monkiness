import { expect, test } from 'vitest'
import type { Tracked } from './applications'
import type { Status } from './status'
import { visibleRows, type View } from './tracker'

function row(id: number, company: string, status: Status, appliedOn: string | null): Tracked {
  return {
    id,
    company,
    role: 'Analyst',
    location: null,
    work_mode: null,
    url: null,
    channel: null,
    referral: null,
    cover_letter: 0,
    salary_note: null,
    notes: id === 3 ? 'Met the team at a conference' : null,
    cv_id: null,
  created_at: '',
    events: [],
    summary: { status, stage: null, appliedOn, lastActivityOn: appliedOn },
    fit: id === 3 ? null : { score: id === 1 ? 0.5 : 0.75, stale: false },
  }
}

const rows = [
  row(1, 'Borealis', 'interview', '2030-02-10'),
  row(2, 'acme', 'rejected', '2030-01-05'),
  row(3, 'Cobalt', 'saved', null),
]

const view = (changes: Partial<View> = {}): View => ({
  search: '',
  status: 'all',
  sortKey: 'company',
  descending: false,
  ...changes,
})

const ids = (v: View) => visibleRows(rows, v).map((r) => r.id)

test('sorts text without regard to case', () => {
  expect(ids(view())).toEqual([2, 1, 3])
  expect(ids(view({ descending: true }))).toEqual([3, 1, 2])
})

test('sorts by date and keeps rows without a date last in both directions', () => {
  expect(ids(view({ sortKey: 'appliedOn' }))).toEqual([2, 1, 3])
  expect(ids(view({ sortKey: 'appliedOn', descending: true }))).toEqual([1, 2, 3])
})

test('sorts by status in pipeline order, not alphabetically', () => {
  expect(ids(view({ sortKey: 'status' }))).toEqual([3, 1, 2])
})

test('filters by status', () => {
  expect(ids(view({ status: 'rejected' }))).toEqual([2])
})

test('searches company and notes, ignoring case and surrounding spaces', () => {
  expect(ids(view({ search: ' ACME ' }))).toEqual([2])
  expect(ids(view({ search: 'conference' }))).toEqual([3])
  expect(ids(view({ search: 'nothing matches' }))).toEqual([])
})

test('sorts by match score and keeps rows without one last in both directions', () => {
  expect(ids(view({ sortKey: 'fit' }))).toEqual([1, 2, 3])
  expect(ids(view({ sortKey: 'fit', descending: true }))).toEqual([2, 1, 3])
})
