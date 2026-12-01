import { expect, test } from 'vitest'
import { matchTerms, normalise } from './terms'

const POSTING = `# About the role
You will own reporting for the commercial team and build dashboards in Power BI.

# What we are looking for
- **5+ years** in analytics, ideally in a B2B business
- Strong **SQL** and one of Python or R
- Experience building dashboards for senior stakeholders
- Comfortable presenting to stakeholders
- Knowledge of dbt is a plus`

const texts = (cv = '') => matchTerms(POSTING, cv).map((term) => term.text)

test('picks out names: acronyms, technical spellings and capitalised tools', () => {
  expect(texts()).toEqual(expect.arrayContaining(['SQL', 'Python', 'R', 'B2B', 'Power BI']))
})

test('keeps an ordinary word only when the posting repeats it', () => {
  expect(texts()).toEqual(expect.arrayContaining(['dashboards', 'stakeholders']))
  expect(texts()).not.toContain('reporting') // said once
  expect(texts()).not.toContain('dbt') // said once, and not written like a name
})

test('ignores grammar, posting filler, numbers and words capitalised only by position', () => {
  const found = texts()
  for (const noise of ['You', 'Strong', 'Experience', 'Comfortable', 'Knowledge', 'years', '5+', 'the'])
    expect(found).not.toContain(noise)
})

test('a phrase replaces the words that only appear inside it', () => {
  expect(texts()).not.toContain('Power')
  expect(texts()).not.toContain('BI')
})

test('formatting marks are not part of any term', () => {
  for (const text of texts()) expect(text).not.toMatch(/[*#]/)
})

test('lists the most mentioned terms first', () => {
  const [first] = matchTerms(POSTING, '')
  expect(first.count).toBe(2)
})

test('marks a term found whatever its case, plural or accents in the CV', () => {
  const cv = 'Built a dashboard in sql and python. Presented to stakeholder groups.'
  const found = Object.fromEntries(matchTerms(POSTING, cv).map((t) => [t.text, t.found]))
  expect(found).toMatchObject({ SQL: true, Python: true, dashboards: true, stakeholders: true })
  expect(found).toMatchObject({ R: false, B2B: false, 'Power BI': false })
  expect(normalise('Análisis')).toBe(normalise('analisis'))
})

test('a phrase is found when the CV writes it as two words or as one', () => {
  const powerBi = (cv: string) => matchTerms(POSTING, cv).find((t) => t.text === 'Power BI')?.found
  expect(powerBi('Reports in Power BI')).toBe(true)
  expect(powerBi('Reports in PowerBI')).toBe(true)
  expect(powerBi('Power users of BI tools')).toBe(false)
})

test('leaves out terms the user has dismissed', () => {
  const kept = matchTerms(POSTING, '', new Set([normalise('stakeholders')]))
  expect(kept.map((t) => t.text)).not.toContain('stakeholders')
})

test('keeps punctuation that belongs to a name', () => {
  const found = matchTerms('We use C++, C#, Node.js and CI/CD daily.', 'c++ and node.js')
  expect(found.map((t) => [t.text, t.found])).toEqual([
    ['C#', false],
    ['C++', true],
    ['CI/CD', false],
    ['Node.js', true],
  ])
})

test('numbers attached to ordinary words are not names, and neither is the word CV', () => {
  const found = matchTerms('A 30-minute call, 24/7 support. Send your CV. We sell B2B and use s3 and 3D.', '')
  expect(found.map((t) => t.text)).toEqual(['3D', 'B2B', 's3'])
})

test('works on a Spanish posting', () => {
  const posting = 'Buscamos experiencia en análisis de datos. El análisis se hace con Python y SQL.'
  const found = matchTerms(posting, 'Analisis con python').map((t) => [t.text, t.found])
  expect(found).toEqual([
    ['análisis', true],
    ['Python', true],
    ['SQL', false],
  ])
})
