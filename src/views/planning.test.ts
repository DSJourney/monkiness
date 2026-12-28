// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test } from 'vitest'
import { fingerprints } from '../lib/fit'
import { comparison, savePreferences } from '../lib/preferences'
import { todayIso } from '../lib/status'
import { button, MODEL, settle, shell, type } from '../test/shell'
import SendDialog from './SendDialog.svelte'
import Tracker from './Tracker.svelte'

let app: ReturnType<typeof shell>
beforeEach(() => {
  app = shell()
  app.db.exec(`
    INSERT INTO documents (id, kind, title, text) VALUES (1, 'cv', 'Version A', 'Private résumé');
    INSERT INTO applications (id, company, role, cv_id, notes, questions_to_ask)
      VALUES (1, 'Acme', 'Analyst', 1, 'Private note', 'How big is the team?'),
             (2, 'Other', 'Manager', NULL, 'Unrelated note', NULL);
    INSERT INTO documents (kind, application_id, title, text) VALUES ('jd', 1, 'a', 'Hybrid role');`)
})
afterEach(() => app.close())

async function open() {
  const view = app.show(Tracker, {})
  await settle()
  button('Acme').click()
  await settle()
  return view
}

test('actions and due dates persist, sort by day and clear together without adding an event', async () => {
  app.db.exec("UPDATE applications SET due_on = '2000-01-01' WHERE id = 2")
  const view = await open()
  type(document.querySelector<HTMLInputElement>('aside section input')!, 'Call the recruiter')
  await settle()
  type(document.querySelector<HTMLInputElement>('aside input[type=date]')!, todayIso())
  await settle()
  await view.leave()
  await open()
  button('Today (2 due)').click()
  await settle()
  const tasks = document.querySelectorAll('.task')
  expect(tasks[0].textContent).toContain('Overdue')
  expect(tasks[1].textContent).toContain('Call the recruiter')
  button('Mark done').click()
  await settle()
  expect(app.rows('SELECT next_action, due_on FROM applications WHERE id = 1'))
    .toEqual([{ next_action: null, due_on: null }])
  expect(app.rows('SELECT * FROM events')).toEqual([])
})

test('hosted comparison waits for approval and shows exactly the user text sent', async () => {
  app.answers.llm_status = () => ({ ...MODEL, local: false, host: 'example.org' })
  app.show(SendDialog, {})
  await savePreferences([
    { text: 'Flexible hours', importance: 'essential', included: true },
    { text: 'Private salary', importance: 'important', included: false },
  ])
  await open()
  button('Does this job fit me?').click()
  await settle()
  button('Compare with posting').click()
  await settle()
  expect(app.sent('llm_request')).toHaveLength(0)
  const preview = document.querySelector('pre')!.textContent
  expect(preview).toContain('Flexible hours')
  expect(preview).toContain('Hybrid role')
  expect(preview).not.toMatch(/Private|essential/)
  button('Cancel').click()
  await settle()
  expect(app.sent('llm_request')).toHaveLength(0)
  button('Compare with posting').click()
  await settle()
  button('Send').click()
  await settle()
  expect(app.sent('llm_request')[0].payload).toMatchObject({
    purpose: 'preferences',
    body: { messages: [{ role: 'system' }, { role: 'user', content: preview }] },
  })
  app.reply({ checks: [{ item: 1, verdict: 'meets', quote: 'invented' }] })
  await settle()
  expect((await comparison(1))?.result.checks[0].verdict).toBe('unknown')
  expect(await comparison(2)).toBeNull()
  button('Close').click()
  await settle()
  button('Interview prep').click()
  await settle()
  const paper = document.querySelector('.paper')!.textContent
  expect(paper).toContain('Flexible hours')
  expect(paper).toContain('How big is the team?')
  expect(paper).toContain('Private résumé')
  expect(paper).toContain('Version A')
  expect(paper).not.toContain('Unrelated note')
  expect(app.sent('llm_request')).toHaveLength(1)
  expect(app.sent('page_fetch')).toHaveLength(0)
  button('Close').click()
  await settle()
  expect(document.querySelector('.paper')).toBeNull()
})

test('closing a comparison cancels it and a late answer cannot be saved', async () => {
  await open()
  button('Does this job fit me?').click()
  await settle()
  button('Add preference').click()
  await settle()
  type(document.querySelector<HTMLInputElement>('[aria-label="Preference"]')!, 'Hybrid')
  button('Save preferences').click()
  await settle()
  button('Compare with posting').click()
  await settle()
  button('Close').click()
  await settle()
  expect(app.sent('llm_cancel')).toHaveLength(1)
  app.reply({ checks: [] })
  await settle()
  expect(await comparison(1)).toBeNull()
})

test('offline prep uses current evidence and gaps and only missed questions for this application', async () => {
  const result = {
    ...fingerprints({ company: 'Acme', role: 'Analyst', description: 'Hybrid role', cv: 'Private résumé' }),
    summary: 'A mix of strengths and gaps.',
    requirements: [
      { kind: 'must_have', note: '', text: 'Strong example', status: 'met', evidence: 'Private résumé' },
      { kind: 'nice_to_have', note: '', text: 'Unverified example', status: 'met', evidence: 'Invented passage' },
      { kind: 'must_have', note: '', text: 'Mentoring', status: 'missing', evidence: '' },
    ],
    suggestions: [],
    warnings: [],
  }
  app.db.prepare("INSERT INTO analyses (application_id, kind, result_json) VALUES (1, 'fit_llm', ?)")
    .run(JSON.stringify(result))
  const add = app.db.prepare('INSERT INTO interviews (application_id, content_json) VALUES (?, ?)')
  const content = {
    finished: true, marks: {}, discarded: ['c'], answers: { a: ['no'], b: ['yes'] },
    questions: ['a', 'b', 'c'].map((id) => ({
      id, question: 'Practice ' + id, format: 'choice', right: ['yes'], criteria: [],
    })),
  }
  add.run(1, JSON.stringify(content))
  add.run(2, JSON.stringify({ ...content, answers: {} }))
  app.answers.llm_status = () => null
  const view = await open()
  button('Interview prep').click()
  await settle()
  const sheet = document.querySelector('.paper')!.textContent
  expect(sheet).toContain('Strong example')
  expect(sheet).toContain('Mentoring')
  expect(sheet).toContain('Practice a')
  expect(sheet).not.toMatch(/Unverified example|Practice b|Practice c/)
  await view.leave()
  app.db.exec("UPDATE documents SET text = 'Changed posting' WHERE kind = 'jd'")
  await open()
  button('Interview prep').click()
  await settle()
  const updated = document.querySelector('.paper')!.textContent
  expect(updated).toContain('changed since this check')
  expect(updated).not.toContain('Strong example')
  expect(app.sent('llm_request')).toHaveLength(0)
})

test('a revised preference makes saved advice stale until restored, without another request', async () => {
  const wants = [{ text: 'Hybrid', importance: 'essential', included: true }] as const
  await savePreferences([...wants])
  await open()
  button('Does this job fit me?').click()
  await settle()
  button('Compare with posting').click()
  await settle()
  app.reply({ checks: [{ item: 1, verdict: 'meets', quote: 'Hybrid role' }] })
  await settle()
  const input = document.querySelector<HTMLInputElement>('[aria-label="Preference"]')!
  type(input, 'Remote')
  await settle()
  expect(document.body.textContent).toContain('changed since this comparison')
  type(input, 'Hybrid')
  await settle()
  expect(document.body.textContent).not.toContain('changed since this comparison')
  expect(app.sent('llm_request')).toHaveLength(1)
})
