import { expect, test } from 'vitest'
import type { Tracked } from './applications'
import type { Status } from './status'
import { agenda, visibleRows, type View } from './tracker'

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
    next_action: null,
    due_on: null,
    questions_to_ask: null,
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

test('the agenda includes undated actions last, and skips applications without a plan', () => {
  const planned = [
    { ...rows[0], next_action: 'Prepare' },
    { ...rows[1], due_on: '2030-01-08' },
    rows[2],
  ]
  expect(agenda(planned).map((r) => r.id)).toEqual([2, 1])
  expect(visibleRows(planned, view({ search: 'prepare' }))).toEqual([planned[0]])
})
