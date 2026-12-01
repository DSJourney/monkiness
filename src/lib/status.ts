// An application's status is never stored. It is worked out from its events by the rules
// below, so the table, the timeline and the funnel can never disagree.

export const STAGES = ['applied', 'screen', 'assessment', 'interview', 'offer'] as const
export const TERMINALS = ['accepted', 'rejected', 'withdrawn'] as const

export type Stage = (typeof STAGES)[number]
export type Terminal = (typeof TERMINALS)[number]
export type EventType = Stage | Terminal | 'response'
export type Status = 'saved' | Stage | Terminal | 'no_reply' | 'went_quiet'

export const EVENT_TYPES: readonly EventType[] = [
  'applied',
  'response',
  'screen',
  'assessment',
  'interview',
  'offer',
  'accepted',
  'rejected',
  'withdrawn',
]

export type DatedEvent = { id: number; type: EventType; occurred_on: string }

export type Summary = {
  status: Status
  /** The furthest stage ever reached, whatever happened afterwards. */
  stage: Stage | null
  appliedOn: string | null
  lastActivityOn: string | null
}

const isStage = (type: EventType): type is Stage => (STAGES as readonly string[]).includes(type)
const isTerminal = (type: EventType): type is Terminal =>
  (TERMINALS as readonly string[]).includes(type)

/** Whole days from one ISO date (YYYY-MM-DD) to another. */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

/** Today's date in the user's own time zone, as YYYY-MM-DD. */
export function todayIso(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function summarise(events: DatedEvent[], today: string, quietDays: number): Summary {
  // Same-day events keep the order they were entered in.
  const ordered = [...events].sort(
    (a, b) => a.occurred_on.localeCompare(b.occurred_on) || a.id - b.id,
  )

  let stage: Stage | null = null
  for (const { type } of ordered) {
    if (isStage(type) && STAGES.indexOf(type) > (stage ? STAGES.indexOf(stage) : -1)) stage = type
  }

  const appliedOn = ordered.find((e) => e.type === 'applied')?.occurred_on ?? null
  const lastActivityOn = ordered.at(-1)?.occurred_on ?? null

  // A response is activity, not progress: it never changes where the application stands.
  const decisive = ordered.findLast((e) => e.type !== 'response')
  const replied = ordered.some((e) => e.type !== 'applied')

  let status: Status
  if (!decisive || !stage) {
    status = decisive && isTerminal(decisive.type) ? decisive.type : 'saved'
  } else if (isTerminal(decisive.type)) {
    // A later stage event (the company came back) would make that event decisive instead.
    status = decisive.type
  } else if (daysBetween(lastActivityOn!, today) > quietDays) {
    status = replied ? 'went_quiet' : 'no_reply'
  } else {
    status = stage
  }

  return { status, stage, appliedOn, lastActivityOn }
}
