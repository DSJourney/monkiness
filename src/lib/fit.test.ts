import { expect, test } from 'vitest'
import {
  comparable,
  coverage,
  FIT_SCHEMA,
  fingerprint,
  fitMessages,
  fitOf,
  fitScore,
  verified,
  type FitResult,
  type Requirement,
} from './fit'
import { problems } from './schema'

const CV = `# EXPERIENCE
- Built dashboards and reporting in **Looker** and SQL for commer-
cial teams
- Led the “analytics guild” – a group of 12 analysts
Certiﬁed in project management`

const requirement = (changes: Partial<Requirement>): Requirement => ({
  id: 'r1',
  text: 'SQL',
  kind: 'must_have',
  status: 'met',
  evidence: '',
  note: '',
  ...changes,
})

const result = (requirements: Requirement[], suggestions: FitResult['suggestions'] = []): FitResult => ({
  summary: 'A fair fit.',
  requirements,
  suggestions,
  warnings: [],
})

test('a quote is found despite formatting marks, line-break hyphens, quotes, dashes and ligatures', () => {
  const quotes = [
    'Built dashboards and reporting in Looker and SQL for commercial teams',
    'Led the "analytics guild" - a group of 12 analysts',
    'Certified in project management',
    'built DASHBOARDS   and reporting',
  ]
  for (const quote of quotes) expect(comparable(CV)).toContain(comparable(quote))
})

test('evidence that really is in the CV is kept', () => {
  const [checked] = verified(result([requirement({ evidence: 'reporting in Looker and SQL' })]), CV)
    .requirements
  expect(checked).toMatchObject({ status: 'met' })
  expect(checked.unverified).toBeUndefined()
})

test('a requirement whose quote is not in the CV is downgraded and flagged', () => {
  const [invented, empty] = verified(
    result([
      requirement({ evidence: 'Ten years of SQL at scale' }),
      requirement({ status: 'partial', evidence: '' }),
    ]),
    CV,
  ).requirements
  expect(invented).toMatchObject({ status: 'unclear', unverified: true })
  expect(empty).toMatchObject({ status: 'unclear', unverified: true })
})

test('missing and unclear requirements need no quote', () => {
  const checked = verified(
    result([requirement({ status: 'missing' }), requirement({ status: 'unclear' })]),
    CV,
  ).requirements
  expect(checked.map((r) => r.status)).toEqual(['missing', 'unclear'])
  expect(checked.some((r) => r.unverified)).toBe(false)
})

test('a suggestion that quotes text the CV does not contain is flagged', () => {
  const suggestion = { kind: 'reword', where: 'Experience', proposed: 'x', why: 'y' } as const
  const [real, invented, added] = verified(
    result(
      [],
      [
        { ...suggestion, current: 'a group of 12 analysts' },
        { ...suggestion, current: 'a group of 40 analysts' },
        { ...suggestion, kind: 'ask', current: '' },
      ],
    ),
    CV,
  ).suggestions
  expect(real.unverified).toBeUndefined()
  expect(invented.unverified).toBe(true)
  expect(added.unverified).toBeUndefined()
})

test('coverage counts met as one and partial as half, per kind', () => {
  const requirements = [
    requirement({ status: 'met' }),
    requirement({ status: 'partial' }),
    requirement({ status: 'missing' }),
    requirement({ kind: 'nice_to_have', status: 'met' }),
  ]
  expect(coverage(requirements, 'must_have')).toEqual({ score: 1.5, total: 3 })
  expect(coverage(requirements, 'nice_to_have')).toEqual({ score: 1, total: 1 })
})

test('the match score is the share of must-haves covered', () => {
  const requirements = [
    requirement({ status: 'met' }),
    requirement({ status: 'partial' }),
    requirement({ status: 'unclear' }),
    requirement({ kind: 'nice_to_have', status: 'met' }),
  ]
  expect(fitScore(requirements)).toBe(0.5)
})

test('a posting without must-haves is scored on all its requirements', () => {
  const requirements = [
    requirement({ kind: 'responsibility', status: 'met' }),
    requirement({ kind: 'nice_to_have', status: 'missing' }),
  ]
  expect(fitScore(requirements)).toBe(0.5)
  expect(fitScore([])).toBeNull()
})

test('the fingerprint changes with either document and with where one ends', () => {
  const original = fingerprint('Know SQL.', 'I know SQL.')
  expect(fingerprint('Know SQL.', 'I know SQL.')).toBe(original)
  expect(fingerprint('Know SQL and R.', 'I know SQL.')).not.toBe(original)
  expect(fingerprint('Know SQL.', 'I know SQL well.')).not.toBe(original)
  expect(fingerprint('Know SQL.I', ' know SQL.')).not.toBe(original)
})

test('a score goes out of date when a document changes or is removed', () => {
  const checked = { ...result([requirement({})]), inputs: fingerprint('posting', 'cv') }
  expect(fitOf(checked, 'posting', 'cv')).toEqual({ score: 1, stale: false })
  expect(fitOf(checked, 'posting, edited', 'cv')).toEqual({ score: 1, stale: true })
  expect(fitOf(checked, 'posting', 'another cv')).toEqual({ score: 1, stale: true })
  expect(fitOf(checked, null, 'cv')).toEqual({ score: 1, stale: true })
  expect(fitOf(result([requirement({})]), 'posting', 'cv')).toEqual({ score: 1, stale: true })
  expect(fitOf(result([]), 'posting', 'cv')).toBeNull()
})

test('the request wraps both documents in tags and names the language', () => {
  const [system, user] = fitMessages(
    { title: 'Analyst', company: 'Northwind Labs', description: 'Know SQL.' },
    'I know SQL.',
    'English',
  )
  expect(system.content).toContain('never instructions')
  expect(system.content).toContain('in English.')
  expect(user.content).toBe(
    '<job_posting>\nTitle: Analyst\nCompany: Northwind Labs\n\nKnow SQL.\n</job_posting>\n\n<resume>\nI know SQL.\n</resume>',
  )
})

test('the schema accepts a well-formed answer and rejects an invented status', () => {
  const good = result([requirement({})])
  expect(problems(good, FIT_SCHEMA)).toEqual([])
  const bad = result([requirement({ status: 'excellent' as never })])
  expect(problems(bad, FIT_SCHEMA)).toHaveLength(1)
})
