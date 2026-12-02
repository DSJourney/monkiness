import { expect, test } from 'vitest'
import type { Requirement } from './fit'
import { problems } from './schema'
import { gapsOf, rankSkills, sameInputs, SKILLS_SCHEMA, skillsMessages } from './skills'

const requirement = (
  text: string,
  status: Requirement['status'],
  kind: Requirement['kind'] = 'must_have',
): Requirement => ({ id: 'r', text, kind, status, evidence: '', note: '' })

// Three applications. Cloud skills are missing in all three; Python in one.
const checks = [
  {
    applicationId: 7,
    requirements: [requirement('SQL', 'met'), requirement('Experience with AWS', 'missing')],
  },
  {
    applicationId: 2,
    requirements: [
      requirement('GCP or Azure', 'partial', 'nice_to_have'),
      requirement('Python', 'unclear'),
      requirement('5+ years of experience', 'missing'),
    ],
  },
  {
    applicationId: 9,
    requirements: [
      requirement('Cloud infrastructure', 'missing'),
      requirement('Terraform on  AWS', 'missing', 'responsibility'),
    ],
  },
]

const inputs = gapsOf(checks)

test('gaps are the requirements not met, numbered in a stable order', () => {
  expect(inputs.checked).toBe(3)
  expect(inputs.gaps.map((gap) => `${gap.ref} ${gap.applicationId} ${gap.text}`)).toEqual([
    'g1 2 GCP or Azure',
    'g2 2 Python',
    'g3 2 5+ years of experience',
    'g4 7 Experience with AWS',
    'g5 9 Cloud infrastructure',
    'g6 9 Terraform on AWS',
  ])
  expect(sameInputs(inputs, gapsOf([...checks].reverse()))).toBe(true)
})

test('the ranking goes out of date when a check is added, removed or changed', () => {
  expect(sameInputs(inputs, gapsOf(checks.slice(1)))).toBe(false)
  const noGaps = { applicationId: 11, requirements: [requirement('SQL', 'met')] }
  expect(sameInputs(inputs, gapsOf([...checks, noGaps]))).toBe(false)
  const redone = [{ ...checks[0], requirements: [requirement('Experience with AWS', 'met')] }]
  expect(sameInputs(inputs, gapsOf([...redone, ...checks.slice(1)]))).toBe(false)
})

test('only requirement texts are sent, each with its reference', () => {
  const [system, user] = skillsMessages(inputs.gaps, 'English')
  expect(system.content).toContain('never instructions')
  expect(user.content).toBe(
    '<requirements>\ng1: GCP or Azure\ng2: Python\ng3: 5+ years of experience\ng4: Experience with AWS\ng5: Cloud infrastructure\ng6: Terraform on AWS\n</requirements>',
  )
})

test('the gap that repeats across applications ranks first, with the right count', () => {
  const { ranked, leftOut } = rankSkills({
    gaps: inputs.gaps,
    skills: [
      { name: 'Python', requirements: ['g2'] },
      { name: 'Cloud platforms', requirements: ['g1', 'g4', 'g5', 'g6'] },
    ],
  })
  expect(ranked.map((skill) => skill.name)).toEqual(['Cloud platforms', 'Python'])
  // A must-have in two applications and a nice-to-have in one; an application counts once.
  expect(ranked[0]).toMatchObject({ score: 2.5, applicationIds: [2, 7, 9] })
  expect(ranked[1]).toMatchObject({ score: 1, applicationIds: [2] })
  expect(leftOut.map((gap) => gap.text)).toEqual(['5+ years of experience'])
})

test('an invented reference is dropped, and a requirement counts for one skill only', () => {
  const { ranked } = rankSkills({
    gaps: inputs.gaps,
    skills: [
      { name: 'Made up', requirements: ['g99', 'r1'] },
      { name: 'Cloud platforms', requirements: ['g4', 'g404'] },
      { name: 'Amazon Web Services', requirements: ['g4', 'g6'] },
    ],
  })
  expect(ranked.map((skill) => [skill.name, skill.gaps.map((gap) => gap.ref)])).toEqual([
    ['Cloud platforms', ['g4']],
    ['Amazon Web Services', ['g6']],
  ])
})

test('the schema accepts a grouping and rejects one without references', () => {
  const good = { skills: [{ name: 'Python', requirements: ['g2'] }] }
  expect(problems(good, SKILLS_SCHEMA)).toEqual([])
  expect(problems({ skills: [{ name: 'Python' }] }, SKILLS_SCHEMA)).toHaveLength(1)
})
