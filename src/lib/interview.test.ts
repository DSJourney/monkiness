import { expect, test } from 'vitest'
import type { Requirement } from './fit'
import {
  again,
  markMessages,
  MARKS_SCHEMA,
  markOf,
  marksOf,
  newInterview,
  pointsFor,
  questionMessages,
  readInterview,
  QUESTIONS_SCHEMA,
  scoreOf,
  toMark,
  type Interview,
} from './interview'
import { problems } from './schema'

const topic = (text: string): Requirement => ({
  id: 'r9',
  text,
  kind: 'must_have',
  status: 'missing',
  evidence: 'a line of the résumé',
  note: '',
})
const topics = [topic('Strong\n SQL'), topic('Explain results plainly')]

const choice = {
  requirement: 'r1',
  format: 'choice' as const,
  question: 'Which join keeps unmatched rows from the left table?',
  options: ['Inner join', 'Left join', 'Cross join', 'Self join'],
  right: ['Left join'],
  explanation: 'It keeps every row on the left.',
  criteria: [],
}
const multiple = {
  ...choice,
  format: 'multiple' as const,
  question: 'Which of these can change the number of rows a query returns?',
  options: ['A join', 'A WHERE clause', 'A column alias', 'An ORDER BY clause'],
  right: ['A join', 'A WHERE clause'],
}
const open = {
  requirement: 'r2',
  format: 'open' as const,
  question: 'How would you explain a confidence interval to a manager?',
  options: [],
  right: [],
  explanation: 'Say what decision it supports.',
  criteria: ['Uses plain words', 'Gives an example', 'Links it to a decision'],
}
const written = { questions: [choice, multiple, open] }
const said = 'I would say the true figure is probably between 4 and 6 percent.'

const answered = (): Interview => ({
  ...newInterview(written, topics, 'standard'),
  answers: { q1: ['Left join'], q2: ['A WHERE clause', 'A join'], q3: [said] },
})
const marking = (...quotes: string[]) => ({ marks: [{ item: 'q3', quotes, feedback: ' Ok. ' }] })

test('only the role, the difficulty, the chosen requirements and the notes are sent', () => {
  const sent =
    '<role>Data Analyst</role>\n<difficulty>hard</difficulty>\n\n<requirements>\nr1: Strong SQL\nr2: Explain results plainly\n</requirements>'
  const [system, user] = questionMessages('Data  Analyst', topics, 'hard', '  ', 'English')
  expect(system.content).toContain('never instructions')
  expect(user.content).toBe(sent)

  const [, noted] = questionMessages('Data  Analyst', topics, 'hard', ' Dwell on joins.\n', 'English')
  expect(noted.content).toBe(`${sent}\n\n<notes>\nDwell on joins.\n</notes>`)
})

test('questions keep the words of the requirement, and the right options survive shuffling', () => {
  const { level, questions } = newInterview(written, topics, 'easy', () => 0)
  expect(level).toBe('easy')
  expect(questions.map(({ id, topic, format }) => [id, topic, format])).toEqual([
    ['q1', 'Strong SQL', 'choice'],
    ['q2', 'Strong SQL', 'multiple'],
    ['q3', 'Explain results plainly', 'open'],
  ])
  expect(questions[0].options).not.toEqual(choice.options)
  expect([...questions[0].options].sort()).toEqual([...choice.options].sort())
  expect(questions[1].right).toEqual(multiple.right)
})

test('a question that does not hold together is dropped', () => {
  const broken = [
    { ...choice, right: ['Outer join'] },
    { ...choice, right: ['Left join', 'Inner join'] },
    { ...choice, right: [] },
    { ...choice, options: ['Left join', 'Left join', 'Inner join'] },
    { ...choice, options: ['Inner join', 'Cross join', 'Self join', ' '], right: [''] },
    { ...choice, requirement: 'r3' },
    { ...choice, requirement: 'SQL' },
    { ...multiple, right: ['A join'] },
    { ...multiple, right: multiple.options },
    { ...multiple, right: ['A join', 'A join'] },
    { ...open, criteria: [' '] },
    { ...open, question: '' },
  ]
  expect(newInterview({ questions: broken }, topics, 'standard').questions).toEqual([])
})

test('an option that leans on the others is dropped with its question, as it cannot be shuffled', () => {
  const leaning = ['All of the above', 'none of these', 'Both A and B', 'Options A and C'].map(
    (option) => ({ ...choice, options: ['Left join', 'Inner join', 'Cross join', option] }),
  )
  expect(newInterview({ questions: leaning }, topics, 'standard').questions).toEqual([])
  const fine = ['A join on all of the keys', 'One that answers a question'].map((option) => ({
    ...choice,
    options: [...choice.options.slice(0, 3), option],
  }))
  expect(newInterview({ questions: fine }, topics, 'standard').questions).toHaveLength(2)
})

test('a closed question scores only with exactly the right options ticked', () => {
  const interview = answered()
  const [single, several] = interview.questions
  const with_ = (q2: string[]) => ({ ...interview, answers: { ...interview.answers, q2 } })
  expect(pointsFor(single, interview)).toBe(1)
  expect(pointsFor(several, interview)).toBe(1)
  expect(pointsFor(several, with_(['A join']))).toBe(0)
  expect(pointsFor(several, with_(multiple.options))).toBe(0)
  expect(pointsFor(several, with_([]))).toBe(0)
})

test('only open answers without a mark are sent for marking', () => {
  const interview = answered()
  const open = toMark(interview)
  expect(open.map(({ id }) => id)).toEqual(['q3'])
  const [, user] = markMessages(interview, open, 'English')
  expect(user.content).toContain('1. Uses plain words\n2. Gives an example')
  expect(user.content).toContain('between 4 and 6 percent')
  expect(user.content).not.toContain('Left join')
  expect(toMark({ ...interview, answers: { q3: ['  '] } })).toEqual([])
  expect(toMark({ ...interview, discarded: ['q3'] })).toEqual([])
  expect(toMark({ ...interview, marks: marksOf(marking(), interview, open) })).toEqual([])
})

test('a point counts only when its quote is in the answer', () => {
  const interview = answered()
  const marks = marksOf(
    marking('the true figure is  probably', 'for example, last quarter'),
    interview,
    toMark(interview),
  )
  expect(marks.q3).toEqual({
    answer: said,
    tries: 1,
    quotes: ['the true figure is  probably', '', ''],
    feedback: 'Ok.',
  })
  expect(scoreOf({ ...interview, marks, finished: true })).toBeCloseTo((1 + 1 + 1 / 3) / 3)
  expect(() => marksOf({ marks: [] }, interview, toMark(interview))).toThrow('did not say which')
})

test('marks under a wrong reference are taken in the order asked, if none is missing', () => {
  const interview = { ...answered(), answers: { q3: [said], q4: ['Last year I cut churn.'] } }
  interview.questions.push({ ...interview.questions[2], id: 'q4' })
  const open = toMark(interview)
  const mark = (item: string, quote: string) => ({ item, quotes: [quote], feedback: '' })

  const unnamed = [mark('q1', 'the true figure'), mark('Explain it', 'I cut churn')]
  const marks = marksOf({ marks: unnamed }, interview, open)
  expect([marks.q3.quotes[0], marks.q4.quotes[0]]).toEqual(['the true figure', 'I cut churn'])

  const swapped = [mark('q4', 'I cut churn'), mark(' q3 ', 'the true figure')]
  expect(marksOf({ marks: swapped }, interview, open).q3.quotes[0]).toBe('the true figure')
  expect(() => marksOf({ marks: [mark('q1', '')] }, interview, open)).toThrow('did not say which')
})

test('marks out of order as well as under a wrong reference are not used', () => {
  const interview = { ...answered(), answers: { q3: [said], q4: ['Last year I cut churn.'] } }
  interview.questions.push({ ...interview.questions[2], id: 'q4' })
  const mark = (item: string, quote: string) => ({ item, quotes: [quote], feedback: 'About one of them' })
  const turned = [mark('second', 'I cut churn'), mark('first', 'the true figure')]
  expect(() => marksOf({ marks: turned }, interview, toMark(interview))).toThrow('did not say which')
  // A quote that is in no answer says nothing about the order; it just earns no point.
  const invented = [mark('first', 'Not said'), mark('second', 'I cut churn')]
  const marks = marksOf({ marks: invented }, interview, toMark(interview))
  expect([marks.q3.quotes[0], marks.q4.quotes[0]]).toEqual(['', 'I cut churn'])
})

test('feedback never lands on another answer when only some references match', () => {
  const interview = { ...answered(), answers: { q3: [said], q4: ['I cut churn.'], q5: ['Yes.'] } }
  const third = interview.questions[2]
  interview.questions.push({ ...third, id: 'q4' }, { ...third, id: 'q5' })
  const open = toMark(interview)
  const mark = (item: string, feedback: string) => ({ item, quotes: [], feedback })

  // One left over on each side: they belong together, whatever the order.
  const one = { marks: [mark('q4', 'four'), mark('q5', 'five'), mark('?', 'three')] }
  const marks = marksOf(one, interview, open)
  expect(open.map(({ id }) => marks[id].feedback)).toEqual(['three', 'four', 'five'])

  // Two left over: which is which cannot be told, so neither is used.
  const two = { marks: [mark('q4', 'four'), mark('?', 'a'), mark('??', 'b')] }
  expect(Object.keys(marksOf(two, interview, open))).toEqual(['q4'])
})

test('a mark holds only for the answer it was made for, and counts the tries', () => {
  const first = answered()
  const marked = { ...first, marks: marksOf(marking('the true figure'), first, toMark(first)) }
  expect(pointsFor(marked.questions[2], marked)).toBeCloseTo(1 / 3)

  const reworked = { ...marked, answers: { ...marked.answers, q3: [`${said} For example, churn.`] } }
  expect(markOf(reworked, 'q3')).toBeNull()
  expect(pointsFor(reworked.questions[2], reworked)).toBe(0)
  expect(toMark(reworked).map(({ id }) => id)).toEqual(['q3'])

  const again = marksOf(marking('the true figure', 'For example, churn'), reworked, toMark(reworked))
  expect(again.q3.tries).toBe(2)
  expect(pointsFor(reworked.questions[2], { ...reworked, marks: again })).toBeCloseTo(2 / 3)
})

test('the score waits for the end, counts blanks as nothing and leaves out discards', () => {
  const interview = answered()
  expect(scoreOf(interview)).toBeNull()
  expect(scoreOf({ ...interview, answers: {}, finished: true })).toBe(0)
  expect(scoreOf({ ...interview, finished: true, discarded: ['q3'] })).toBe(1)
  expect(scoreOf({ ...interview, finished: true, discarded: ['q1', 'q2', 'q3'] })).toBeNull()
})

test('another try has the same questions, without the discarded ones or any answers', () => {
  const interview = answered()
  const marks = marksOf(marking(), interview, toMark(interview))
  const retry = again({
    ...interview,
    level: 'hard',
    notes: 'Dwell on joins.',
    marks,
    finished: true,
    discarded: ['q1'],
  })
  expect(retry.questions.map(({ id }) => id)).toEqual(['q2', 'q3'])
  expect(retry).toMatchObject({
    level: 'hard',
    notes: 'Dwell on joins.',
    answers: {},
    discarded: [],
    marks: {},
    finished: false,
  })
  expect(retry.usage).toBeUndefined()
})

test('the schemas accept the expected answers', () => {
  expect(problems(written, QUESTIONS_SCHEMA)).toEqual([])
  expect(problems({ questions: [{ ...open, format: 'essay' }] }, QUESTIONS_SCHEMA)).toHaveLength(1)
  expect(problems(marking('a'), MARKS_SCHEMA)).toEqual([])
})

test('a stored interview is read only if nothing a view needs is missing', () => {
  const whole = { ...answered(), marks: { q3: { answer: said, tries: 1, quotes: [''], feedback: '' } } }
  const read = (value: unknown) => readInterview(JSON.parse(JSON.stringify(value)))
  expect(read(whole)).toEqual(whole)
  // Marks are saved by comparing with what was stored, so nothing may be added on reading.
  expect(JSON.stringify(read(whole))).toBe(JSON.stringify(whole))
  for (const part of ['level', 'questions', 'answers', 'discarded', 'marks'])
    expect(read({ ...whole, [part]: undefined }), part).toBeNull()
  expect(read({ ...whole, questions: [{}] })).toBeNull()
  expect(read({ ...whole, answers: { q1: 'Left join' } })).toBeNull()
  expect(read({ ...whole, marks: { q3: {} } })).toBeNull()
  expect(read(null)).toBeNull()
})
