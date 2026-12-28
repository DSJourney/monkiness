import { expect, test } from 'vitest'
import {
  comparable,
  coverage,
  FIT_SCHEMA,
  fingerprint,
  fingerprints,
  fitMessages,
  fitOf,
  fitScore,
  readFit,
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

test('a score goes out of date when anything the check read changes or is removed', () => {
  const read = { role: 'Analyst', company: 'Acme', description: 'posting', cv: 'cv' }
  const checked = { ...result([requirement({})]), ...fingerprints(read) }
  const stale = (changes: Partial<typeof read> | { description: null }, from: FitResult = checked) =>
    fitOf(from, { ...read, ...changes })?.stale
  expect(fitOf(checked, read)).toEqual({ score: 1, stale: false })
  expect(stale({ description: 'posting, edited' })).toBe(true)
  expect(stale({ cv: 'another cv' })).toBe(true)
  expect(stale({ description: null })).toBe(true)
  expect(stale({ role: 'Lead Analyst' })).toBe(true)
  expect(stale({ company: 'Borealis' })).toBe(true)
  expect(stale({}, result([requirement({})]))).toBe(true)
  // A check by an earlier build noted the two documents only, and is judged by those.
  const earlier = { ...result([requirement({})]), inputs: fingerprint('posting', 'cv') }
  expect(stale({ role: 'Lead Analyst' }, earlier)).toBe(false)
  expect(stale({ cv: 'another cv' }, earlier)).toBe(true)
  expect(fitOf(result([]), read)).toBeNull()
})

test('formatting marks alone are not a quote', () => {
  const [bare, spaced] = verified(
    result([requirement({ evidence: '**' }), requirement({ evidence: ' \u00ad ' })]),
    'Sales',
  ).requirements
  expect([bare.status, spaced.status]).toEqual(['unclear', 'unclear'])
  expect(fitScore([bare])).toBe(0)
})

test('an invented quote is not shown for a requirement that claims nothing', () => {
  const [invented, real] = verified(
    result([
      requirement({ status: 'missing', evidence: 'Ten years of SQL at scale' }),
      requirement({ status: 'unclear', evidence: 'a group of 12 analysts' }),
    ]),
    CV,
  ).requirements
  expect(invented).toMatchObject({ status: 'missing', evidence: '' })
  expect(real.evidence).toBe('a group of 12 analysts')
})

test('requirements never share an id, whatever the model or an earlier build gave them', () => {
  const twins = result([requirement({}), requirement({ text: 'Python' })])
  expect(verified(twins, CV).requirements.map(({ id }) => id)).toEqual(['r1', 'r2'])
  expect(readFit(twins)?.requirements.map(({ id }) => id)).toEqual(['r1', 'r2'])
  for (const damaged of [null, 'text', {}, { requirements: 'none' }])
    expect(readFit(damaged)).toBeNull()
})

test('a stored check is read only if nothing a view needs is missing', () => {
  const whole = { ...result([requirement({})]), inputs: 'x', usage: { input: 1, output: 1 } }
  expect(readFit(whole)).toMatchObject({ inputs: 'x', requirements: [{ id: 'r1' }] })
  for (const part of ['text', 'kind', 'status', 'evidence']) {
    const partial = { ...requirement({}), [part]: undefined }
    expect(readFit({ ...whole, requirements: [partial] }), part).toBeNull()
  }
  expect(readFit({ ...whole, suggestions: [{}] })).toBeNull()
  expect(readFit([])).toBeNull()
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
  const written = (changes: Partial<Requirement>) => {
    const { text, kind, status, evidence, note } = requirement(changes)
    return { ...result([]), requirements: [{ text, kind, status, evidence, note }] }
  }
  expect(problems(written({}), FIT_SCHEMA)).toEqual([])
  const bad = written({ status: 'excellent' as never })
  expect(problems(bad, FIT_SCHEMA)).toHaveLength(1)
})
