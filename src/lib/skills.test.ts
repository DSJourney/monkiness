import { expect, test } from 'vitest'
import { cvFingerprint, type Requirement } from './fit'
import { problems } from './schema'
import {
  confirmed,
  inputsOf,
  rankSkills,
  readSkills,
  sameInputs,
  SKILLS_SCHEMA,
  skillsMessages,
} from './skills'

const requirement = (
  text: string,
  status: Requirement['status'],
  kind: Requirement['kind'] = 'must_have',
): Requirement => ({ id: 'r', text, kind, status, evidence: '', note: '' })

// Three applications. Cloud skills are missing in all three, SQL is covered in all three,
// Python is covered in one and missing in another. Two were checked against résumé 1, the
// third against résumé 2.
const checks = [
  {
    applicationId: 7,
    cvId: 1,
    requirements: [requirement('SQL', 'met'), requirement('Experience with AWS', 'missing')],
  },
  {
    applicationId: 2,
    cvId: 1,
    requirements: [
      requirement('GCP or Azure', 'partial', 'nice_to_have'),
      requirement('Python', 'unclear'),
      requirement('Advanced SQL', 'met', 'nice_to_have'),
      requirement('5+ years of experience', 'missing'),
    ],
  },
  {
    applicationId: 9,
    cvId: 2,
    requirements: [
      requirement('Cloud infrastructure', 'missing'),
      requirement('Terraform on  AWS', 'missing', 'responsibility'),
      requirement('Python scripting', 'met'),
      requirement('Strong SQL', 'met'),
    ],
  },
]

// With no résumé chosen, every fit check speaks for itself.
const inputs = inputsOf(checks, null)

const resume = { id: 1, text: 'Skills\nPython – five years of scripting\nSQL: advanced' }
const against = inputsOf(checks, resume)

const grouped = {
  asked: inputs.asked,
  skills: [
    { name: 'SQL', requirements: ['r3', 'r5', 'r10'] },
    { name: 'Python', requirements: ['r2', 'r9'] },
    { name: 'Cloud platforms', requirements: ['r1', 'r6', 'r7', 'r8'] },
  ],
}

test('every requirement is listed with whether it was met, in a stable order', () => {
  expect(inputs.checked).toBe(3)
  const listed = inputs.asked.map(
    (item) => `${item.ref} ${item.applicationId} ${item.text} ${item.met}`,
  )
  expect(listed).toEqual([
    'r1 2 GCP or Azure false',
    'r2 2 Python false',
    'r3 2 Advanced SQL true',
    'r4 2 5+ years of experience false',
    'r5 7 SQL true',
    'r6 7 Experience with AWS false',
    'r7 9 Cloud infrastructure false',
    'r8 9 Terraform on AWS false',
    'r9 9 Python scripting true',
    'r10 9 Strong SQL true',
  ])
  expect(sameInputs(inputs, inputsOf([...checks].reverse(), null))).toBe(true)
})

test('the ranking goes out of date when a check is added, removed or changed', () => {
  expect(sameInputs(inputs, inputsOf(checks.slice(1), null))).toBe(false)
  const another = { applicationId: 11, cvId: 1, requirements: [] }
  expect(sameInputs(inputs, inputsOf([...checks, another], null))).toBe(false)
  const redone = {
    applicationId: 7,
    cvId: 1,
    requirements: [requirement('SQL', 'missing'), requirement('Experience with AWS', 'missing')],
  }
  expect(sameInputs(inputs, inputsOf([redone, ...checks.slice(1)], null))).toBe(false)
})

test('only requirement texts are sent, each with its reference', () => {
  const [system, user] = skillsMessages(inputs.asked.slice(0, 3), resume.text, 'English')
  expect(system.content).toContain('never instructions')
  expect(system.content).toContain('"covered" stays an empty list')
  expect(user.content).toBe(
    '<requirements>\nr1: GCP or Azure\nr2: Python\nr3: Advanced SQL\n</requirements>',
  )
})

test('a check made against another résumé leaves its requirements to be judged', () => {
  expect(against.asked.map((item) => item.met)).toEqual([
    ...inputs.asked.slice(0, 6).map((item) => item.met),
    null,
    null,
    null,
    null,
  ])
  // The ranking is tied to the résumé it was judged against, and only then.
  expect(sameInputs(against, inputsOf(checks, { ...resume }))).toBe(true)
  expect(sameInputs(against, inputsOf(checks, { id: 1, text: 'Rewritten' }))).toBe(false)
  expect(sameInputs(against, inputs)).toBe(false)
  expect(inputsOf(checks.slice(0, 2), resume).cv).toBeUndefined()
  expect(inputs.cv).toBeUndefined()
})

test('a check stops speaking for a résumé whose text has been edited since', () => {
  const noted = [{ ...checks[0], cv: cvFingerprint(resume.text) }]
  expect(inputsOf(noted, resume).asked.map((item) => item.met)).toEqual([true, false])
  const edited = { id: 1, text: 'Skills\nNone of those' }
  expect(inputsOf(noted, edited).asked.map((item) => item.met)).toEqual([null, null])
  expect(sameInputs(inputsOf(noted, resume), inputsOf(noted, edited))).toBe(false)
})

test('the résumé is sent only with requirements to judge, and names which', () => {
  const [system, user] = skillsMessages(against.asked, resume.text, 'English')
  expect(system.content).toContain('<judge>')
  expect(user.content).toContain(`<resume>\n${resume.text}\n</resume>`)
  expect(user.content).toMatch(/<judge>r7, r8, r9, r10<\/judge>$/)
})

test('a verdict from the model counts only with a quote that is in the résumé', () => {
  const answer = {
    skills: grouped.skills,
    covered: [
      { requirement: 'r9', evidence: 'Python - five  years of scripting' },
      { requirement: 'r10', evidence: 'SQL: expert' }, // not what the résumé says
      { requirement: 'r7', evidence: '' },
      { requirement: 'r8', evidence: '**' }, // nothing but formatting
      { requirement: 'r1', evidence: 'SQL: advanced' }, // not one it was asked to judge
    ],
  }
  const kept = confirmed(answer, against.asked, resume.text)
  expect(kept.covered.map((verdict) => verdict.requirement)).toEqual(['r9'])

  const { develop, covered } = rankSkills({ ...kept, asked: against.asked })
  // SQL is no longer covered everywhere: the quote for the third application did not hold.
  // It lacks in one application, as Python does, and comes first because more ask for it.
  expect(develop.map((skill) => [skill.name, skill.lackingIds])).toEqual([
    ['Cloud platforms', [2, 7, 9]],
    ['SQL', [9]],
    ['Python', [2]],
  ])
  expect(covered).toEqual([])
})

test('the gap that repeats across applications ranks first, with the right count', () => {
  const { develop, leftOut } = rankSkills(grouped)
  expect(develop.map((skill) => skill.name)).toEqual(['Cloud platforms', 'Python'])
  // A must-have in two applications and a nice-to-have in one; an application counts once.
  expect(develop[0]).toMatchObject({ lackingScore: 2.5, lackingIds: [2, 7, 9] })
  // Asked for by two applications, covered in one of them.
  expect(develop[1]).toMatchObject({ lackingIds: [2], applicationIds: [2, 9], lackingScore: 1 })
  expect(leftOut.map((item) => item.text)).toEqual(['5+ years of experience'])
})

test('a skill met wherever it is asked for is listed as covered, most asked first', () => {
  const { covered } = rankSkills({
    ...grouped,
    skills: [{ name: 'Scripting', requirements: ['r9'] }, ...grouped.skills],
  })
  expect(covered.map((skill) => [skill.name, skill.applicationIds, skill.score])).toEqual([
    ['SQL', [2, 7, 9], 2.5],
    ['Scripting', [9], 1],
  ])
})

test('two groups under one name are counted as one skill', () => {
  const { develop } = rankSkills({
    asked: inputs.asked,
    skills: [
      { name: 'Cloud', requirements: ['r6'] },
      { name: ' cloud', requirements: ['r7', 'r6'] },
    ],
  })
  expect(develop.map((skill) => [skill.name, skill.lackingIds])).toEqual([['Cloud', [7, 9]]])
})

test('an invented reference is dropped, and a requirement counts for one skill only', () => {
  const { develop } = rankSkills({
    asked: inputs.asked,
    skills: [
      { name: 'Made up', requirements: ['r99', 'g1'] },
      { name: 'Cloud platforms', requirements: ['r6', 'r404'] },
      { name: 'Amazon Web Services', requirements: ['r6', 'r8'] },
    ],
  })
  expect(develop.map((skill) => [skill.name, skill.asked.map((item) => item.ref)])).toEqual([
    ['Cloud platforms', ['r6']],
    ['Amazon Web Services', ['r8']],
  ])
})

test('the schema accepts a grouping and rejects one without references', () => {
  const good = { skills: [{ name: 'Python', requirements: ['r2'] }], covered: [] }
  expect(problems(good, SKILLS_SCHEMA)).toEqual([])
  expect(problems({ skills: [{ name: 'Python' }], covered: [] }, SKILLS_SCHEMA)).toHaveLength(1)
  const quoted = { ...good, covered: [{ requirement: 'r2' }] }
  expect(problems(quoted, SKILLS_SCHEMA)).toHaveLength(1)
})

test('a stored ranking is read if it is whole, also one from before "covered" was kept', () => {
  const asked = [{ ref: 'r1', applicationId: 1, text: 'SQL', kind: 'must_have', met: true }]
  const old = { skills: [{ name: 'SQL', requirements: ['r1'] }], asked, checked: 1 }
  expect(readSkills(old)).toEqual(old)
  expect(readSkills({ ...old, covered: [] })).toEqual({ ...old, covered: [] })
  expect(readSkills({ ...old, asked: [{ ...asked[0], kind: undefined }] })).toBeNull()
  expect(readSkills({ ...old, skills: [{ name: 'SQL' }] })).toBeNull()
  expect(readSkills(null)).toBeNull()
})
