// What the tracker table shows: which rows, in which order, and the CSV of the same.

import type { Tracked } from './applications'
import type { Status } from './status'

export const SORT_KEYS = [
  'company',
  'role',
  'location',
  'appliedOn',
  'status',
  'fit',
  'lastActivityOn',
  'channel',
  'referral',
] as const
export type SortKey = (typeof SORT_KEYS)[number]

export type View = {
  search: string
  status: Status | 'all'
  sortKey: SortKey
  descending: boolean
}

/** Statuses in the order an application moves through them; used to sort by status. */
export const STATUS_ORDER: readonly Status[] = [
  'saved',
  'applied',
  'screen',
  'assessment',
  'interview',
  'offer',
  'accepted',
  'no_reply',
  'went_quiet',
  'rejected',
  'withdrawn',
]

/** Which colour a status dot takes. */
export function toneOf(status: Status): 'idle' | 'active' | 'positive' | 'negative' | 'muted' {
  if (status === 'saved') return 'idle'
  if (status === 'offer' || status === 'accepted') return 'positive'
  if (status === 'rejected') return 'negative'
  if (status === 'withdrawn' || status === 'no_reply' || status === 'went_quiet') return 'muted'
  return 'active'
}

function sortValue(row: Tracked, key: SortKey): string | number | null {
  switch (key) {
    case 'appliedOn':
      return row.summary.appliedOn
    case 'lastActivityOn':
      return row.summary.lastActivityOn
    case 'status':
      return STATUS_ORDER.indexOf(row.summary.status)
    case 'fit':
      return row.fit?.score ?? null
    default:
      return row[key]?.toLowerCase() ?? null
  }
}

export function visibleRows(rows: Tracked[], view: View): Tracked[] {
  const needle = view.search.trim().toLowerCase()
  const matches = (row: Tracked) =>
    (view.status === 'all' || row.summary.status === view.status) &&
    (!needle ||
      [row.company, row.role, row.location, row.referral, row.notes, row.next_action].some((text) =>
        text?.toLowerCase().includes(needle),
      ))

  const direction = view.descending ? -1 : 1
  return rows.filter(matches).sort((a, b) => {
    const [x, y] = [sortValue(a, view.sortKey), sortValue(b, view.sortKey)]
    // Rows without a value always go last, whichever way the column is sorted.
    if (x === null || y === null) return x === y ? a.id - b.id : x === null ? 1 : -1
    const order = typeof x === 'number' ? x - (y as number) : x.localeCompare(y as string)
    return order * direction || a.id - b.id
  })
}

/** ISO dates sort in calendar order. Undated actions follow the dated ones. */
export function agenda(rows: Tracked[]) {
  return rows
    .filter((row) => row.next_action || row.due_on)
    .sort((a, b) => {
      if (!a.due_on || !b.due_on) return Number(!a.due_on) - Number(!b.due_on)
      return a.due_on.localeCompare(b.due_on)
    })
}
