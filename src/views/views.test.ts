// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test } from 'vitest'
import { newInterview } from '../lib/interview'
import { beforeLeaving, go, nav } from '../lib/nav.svelte'
import { button, MODEL, settle, shell, type } from '../test/shell'
import Cvs from './Cvs.svelte'
import Interviews from './Interviews.svelte'
import LlmSettings from './LlmSettings.svelte'
import NewApplication from './NewApplication.svelte'
import SendDialog from './SendDialog.svelte'
import Settings from './Settings.svelte'
import Skills from './Skills.svelte'
import Tracker from './Tracker.svelte'

let app: ReturnType<typeof shell>
beforeEach(() => (app = shell()))
afterEach(() => app.close())

const fit = {
  summary: 'Fair.',
  requirements: [
    { text: 'SQL', kind: 'must_have', status: 'met', evidence: 'I know SQL', note: '' },
  ],
  suggestions: [],
  warnings: [],
}

/** Two applications, each with a posting and the same résumé sent. */
function two() {
  app.db.exec(`
    INSERT INTO documents (id, kind, title, text) VALUES (1, 'cv', 'CV', 'I know SQL');
    INSERT INTO applications (id, company, role, cv_id, url) VALUES
      (1, 'Acme', 'Analyst', 1, 'https://example.com/1'), (2, 'Borealis', 'Lead', 1, NULL);
    INSERT INTO documents (kind, application_id, title, text) VALUES
      ('jd', 1, 'a', 'Acme wants SQL'), ('jd', 2, 'b', 'Borealis wants tact');`)
}

test('a fit check is saved for the application it was started on, whichever is open by then', async () => {
  two()
  app.show(Tracker, {})
  await settle()
  button('Acme').click()
  await settle()
  button('Run fit check').click()
  await settle()
  button('Borealis').click()
  await settle()
  app.reply(fit)
  await settle()
  expect(app.rows('SELECT application_id, cv_id FROM analyses')).toEqual([{ application_id: 1, cv_id: 1 }])
})

test('a fetched posting is saved for the application it was fetched for', async () => {
  two()
  app.db.exec("DELETE FROM documents WHERE kind = 'jd'")
  app.show(Tracker, {})
  await settle()
  button('Acme').click()
  await settle()
  button('Fetch from the link').click()
  await settle()
  button('Borealis').click()
  await settle()
  app.waiting.shift()!.resolve({
    url: 'https://example.com/1',
    html: `<main>${'Acme wants an analyst who knows SQL. '.repeat(10)}</main>`,
  })
  await settle()
  expect(app.rows("SELECT application_id FROM documents WHERE kind = 'jd'")).toEqual([
    { application_id: 1 },
  ])
})

const field = <Field extends HTMLElement = HTMLInputElement>(selector: string) => {
  const found = document.querySelector<Field>(selector)
  if (!found) throw new Error(`Nothing matches ${selector}`)
  return found
}

const page = (words: string) => ({
  url: 'https://example.com/final',
  html: `<script type="application/ld+json">${JSON.stringify({
    '@type': 'JobPosting',
    title: 'Analyst',
    hiringOrganization: 'Acme',
    description: words,
  })}</script>`,
})

test('a late result is not given to a new application under the number of a deleted one', async () => {
  two()
  app.show(Tracker, {})
  await settle()
  button('Borealis').click()
  await settle()
  button('Run fit check').click()
  await settle()
  app.db.exec(`
    DELETE FROM applications WHERE id = 2;
    INSERT INTO applications (company, role, created_at) VALUES ('Cobalt', 'Manager', '2030-01-07');`)
  expect(app.rows('SELECT max(id) AS id FROM applications')).toEqual([{ id: 2 }])
  app.reply(fit)
  await settle()
  expect(app.rows('SELECT * FROM analyses')).toEqual([])
  expect(document.body.textContent).toContain('deleted or replaced in the meantime')
})

test('a damaged fit check does not keep the applications from being shown', async () => {
  two()
  app.db.exec(`INSERT INTO analyses (application_id, kind, result_json) VALUES
    (1, 'fit_llm', '{ broken'), (2, 'fit_llm', '{}')`)
  app.show(Tracker, {})
  await settle()
  expect(button('Acme')).toBeTruthy()
  expect(button('Borealis')).toBeTruthy()
})

test('a fetched posting does not replace a description written while it was on its way', async () => {
  two()
  app.db.exec("DELETE FROM documents WHERE kind = 'jd'")
  app.show(Tracker, {})
  await settle()
  button('Acme').click()
  await settle()
  button('Fetch from the link').click()
  await settle()
  type(field<HTMLTextAreaElement>('textarea[placeholder="Paste the posting here"]'), 'Written by hand')
  await settle()
  app.waiting.shift()!.resolve(page('Fetched words'))
  await settle()
  expect(app.rows("SELECT text FROM documents WHERE kind = 'jd'")).toEqual([
    { text: 'Written by hand' },
  ])
  expect(document.body.textContent).toContain('what was fetched was not saved')
})

test('a fetched posting is not saved once the application has another link', async () => {
  two()
  app.db.exec("DELETE FROM documents WHERE kind = 'jd'")
  app.show(Tracker, {})
  await settle()
  button('Acme').click()
  await settle()
  button('Fetch from the link').click()
  await settle()
  type(field('aside input[type="url"]'), 'https://example.com/other')
  await settle()
  app.waiting.shift()!.resolve(page('Fetched words'))
  await settle()
  expect(app.rows('SELECT url FROM applications WHERE id = 1')).toEqual([
    { url: 'https://example.com/other' },
  ])
  expect(app.rows("SELECT text FROM documents WHERE kind = 'jd'")).toEqual([])
})

/** An interview with one open question, already answered. */
function interview() {
  two()
  const requirement = { ...fit.requirements[0], id: 'r1' } as never
  const open = {
    requirement: 'r1',
    format: 'open' as const,
    question: 'Why SQL?',
    options: [],
    right: [],
    explanation: '',
    criteria: ['Says why'],
  }
  const content = newInterview({ questions: [open] }, [requirement], 'standard')
  content.answers = { q1: ['old answer'] }
  app.db
    .prepare('INSERT INTO interviews (application_id, content_json) VALUES (1, ?)')
    .run(JSON.stringify(content))
}
const stored = () => JSON.parse(app.rows('SELECT content_json AS json FROM interviews')[0].json)
const marks = { marks: [{ item: 'q1', quotes: ['old answer'], feedback: 'Fine.' }] }

test('marking an answer saves its mark', async () => {
  interview()
  app.show(Interviews, {})
  await settle()
  button('Continue').click()
  await settle()
  button('Mark this answer').click()
  await settle()
  app.reply(marks)
  await settle()
  expect(stored().marks.q1.quotes).toEqual(['old answer'])
})

test('leaving an interview while it is marked cancels that, and newer answers stay', async () => {
  interview()
  const first = app.show(Interviews, {})
  await settle()
  button('Continue').click()
  await settle()
  button('Mark this answer').click()
  await settle()
  await first.leave()
  expect(app.sent('llm_cancel')).toHaveLength(1)

  app.show(Interviews, {})
  await settle()
  button('Continue').click()
  await settle()
  type(field<HTMLTextAreaElement>('article textarea'), 'my new answer')
  await settle()
  app.reply(marks) // too late to be cancelled
  await settle()
  expect(stored().answers.q1).toEqual(['my new answer'])
  expect(stored().marks).toEqual({})
})

test('marks are not saved over an interview that changed while it was being marked', async () => {
  interview()
  app.show(Interviews, {})
  await settle()
  button('Continue').click()
  await settle()
  button('Mark this answer').click()
  await settle()
  app.db.exec("UPDATE interviews SET content_json = replace(content_json, 'old', 'new')")
  app.reply(marks)
  await settle()
  expect(stored().answers.q1).toEqual(['new answer'])
  expect(document.body.textContent).toContain('changed while it was being marked')
})

/** Opens the form, fetches a posting into it and waits for the fields to be filled. */
async function fetched(created: (id: number) => void = () => {}) {
  app.show(NewApplication, { oncreated: created, oncancel: () => {} })
  await settle()
  type(field('#new-link'), 'https://example.com/1')
  await settle()
  button('Fetch').click()
  await settle()
  app.waiting.shift()!.resolve(page('Know SQL'))
  await settle()
}

test('an application from a link is saved with its posting and the page it came from', async () => {
  let id = 0
  await fetched((added) => (id = added))
  button('Add').click()
  await settle()
  expect(app.rows('SELECT id, company, role, url FROM applications')).toEqual([
    { id, company: 'Acme', role: 'Analyst', url: 'https://example.com/1' },
  ])
  expect(app.rows('SELECT application_id, text, source_url FROM documents')).toEqual([
    { application_id: id, text: 'Know SQL', source_url: 'https://example.com/final' },
  ])
  expect(app.rows('SELECT application_id, type FROM events')).toEqual([
    { application_id: id, type: 'applied' },
  ])
})

test('changing the link drops what was read from the old page, not what was typed', async () => {
  await fetched()
  const [company, role] = document.querySelectorAll<HTMLInputElement>('input[required]')
  type(role, 'Lead Analyst')
  type(field('#new-link'), 'https://example.com/2')
  await settle()
  expect([company.value, role.value]).toEqual(['', 'Lead Analyst'])
  type(company, 'Borealis')
  await settle()
  button('Add').click()
  await settle()
  expect(app.rows('SELECT url FROM applications')).toEqual([{ url: 'https://example.com/2' }])
  expect(app.rows('SELECT * FROM documents')).toEqual([])
})

test('an application that cannot be saved whole is not saved in part, nor twice', async () => {
  await fetched()
  app.db.exec(`CREATE TRIGGER full BEFORE INSERT ON documents
    BEGIN SELECT raise(ABORT, 'disk full'); END`)
  button('Add').click()
  await settle()
  expect(document.body.textContent).toContain('disk full')
  expect(app.rows('SELECT * FROM applications')).toEqual([])
  app.db.exec('DROP TRIGGER full')
  button('Add').click()
  await settle()
  expect(app.rows('SELECT * FROM applications')).toHaveLength(1)
})

test('a key typed for one address does not stay in the form for another', async () => {
  const hosted = { base_url: 'https://one.example.com/v1', model: 'm', host: 'one.example.com' }
  app.answers.llm_status = () => ({ ...hosted, local: false, key_saved: true })
  app.answers.llm_configure = () => false // the user says no in the native dialog
  app.show(LlmSettings, {})
  await settle()
  type(field('#llm-address'), 'https://two.example.com/v1')
  type(field('#llm-key'), 'key-for-two')
  await settle()
  button('Save').click()
  await settle()
  expect(app.sent('llm_configure')[0].payload.key).toBe('key-for-two')
  expect(field('#llm-address').value).toBe(hosted.base_url)
  expect(field('#llm-key').value).toBe('')

  type(field('#llm-key'), 'key-for-one')
  type(field('#llm-address'), 'https://three.example.com/v1')
  await settle()
  expect(field('#llm-key').value).toBe('')
})

test('unsaved résumé text keeps the user from leaving until it is saved or discarded', async () => {
  app.db.exec("INSERT INTO documents (kind, title, text) VALUES ('cv', 'Mine', '')")
  nav.view = 'cvs'
  const shown = app.show(Cvs, {})
  await settle()
  button('Mine').click()
  await settle()
  type(field<HTMLTextAreaElement>('textarea'), 'A draft')
  await settle()
  go('tracker')
  await settle()
  expect(nav.view).toBe('cvs')
  expect(document.body.textContent).toContain('Save or discard your changes first')
  button('Save').click()
  await settle()
  go('tracker')
  expect(nav.view).toBe('tracker')

  // A view that has gone no longer has a say.
  const stop = beforeLeaving(() => false)
  stop()
  await shown.leave()
  go('settings')
  expect(nav.view).toBe('settings')
})

/** A saved fit check of the first application, for the views that build on one. */
const checkFirst = (requirement = fit.requirements[0]) =>
  app.db
    .prepare("INSERT INTO analyses (application_id, kind, cv_id, result_json) VALUES (1, 'fit_llm', 1, ?)")
    .run(JSON.stringify({ ...fit, requirements: [requirement] }))

async function practiseFirst() {
  nav.practise = 1
  const view = app.show(Interviews, {})
  await settle()
  field<HTMLInputElement>('input[type="checkbox"]').click()
  await settle()
  button('Write the questions').click()
  await settle()
  return view
}

const question = {
  requirement: 'r1',
  format: 'open',
  question: 'Why SQL?',
  options: [],
  right: [],
  explanation: '',
  criteria: ['Says why'],
}

// Work whose result is saved even if the user has gone elsewhere, by how it is started, what
// comes back and where it ends up.
const lasting = [
  {
    what: 'a fit check',
    async start() {
      const view = app.show(Tracker, {})
      await settle()
      button('Acme').click()
      await settle()
      button('Run fit check').click()
      return view
    },
    arrive: () => app.reply(fit),
    saved: "SELECT id FROM analyses WHERE kind = 'fit_llm'",
  },
  {
    what: 'a skills ranking',
    async start() {
      checkFirst()
      const view = app.show(Skills, {})
      await settle()
      button('Work out skills').click()
      return view
    },
    arrive: () => app.reply({ skills: [{ name: 'SQL', requirements: ['r1'] }], covered: [] }),
    saved: "SELECT id FROM analyses WHERE kind = 'skills'",
  },
  {
    what: 'a new interview',
    async start() {
      checkFirst()
      return practiseFirst()
    },
    arrive: () => app.reply({ questions: [question] }),
    saved: 'SELECT id FROM interviews',
  },
  {
    what: 'a fetched posting',
    async start() {
      app.db.exec("DELETE FROM documents WHERE kind = 'jd'")
      const view = app.show(Tracker, {})
      await settle()
      button('Acme').click()
      await settle()
      button('Fetch from the link').click()
      return view
    },
    arrive: () => app.waiting.shift()!.resolve(page('Fetched words')),
    saved: "SELECT id FROM documents WHERE kind = 'jd'",
  },
]

test.each(lasting)('data cannot be replaced while $what is still to be saved', async (work) => {
  two()
  const { leave } = await work.start()
  await settle()
  await leave()
  app.show(Settings, {})
  await settle()
  expect(button('Import…').disabled).toBe(true)
  expect(document.body.textContent).toContain('still on its way')
  work.arrive()
  await settle()
  expect(app.rows(work.saved)).toHaveLength(1)
  expect(button('Import…').disabled).toBe(false)
  expect(document.body.textContent).not.toContain('still on its way')
})

test('no other view opens while data is being replaced', async () => {
  let finish: (backup: string | null) => void = () => {}
  app.answers.import_data = () => new Promise((resolve) => (finish = resolve))
  nav.view = 'settings'
  const view = app.show(Settings, {})
  await settle()
  button('Import…').click()
  await settle()
  go('tracker')
  await settle()
  expect(nav.view).toBe('settings')
  expect(document.body.textContent).toContain('Finish the import first')
  finish(null) // the user picked no file
  await settle()
  go('tracker')
  expect(nav.view).toBe('tracker')
  await view.leave()
})

test('one damaged interview does not keep the others from being listed', async () => {
  interview()
  app.db.exec(`INSERT INTO interviews (application_id, content_json) VALUES (1, '{"questions":[{}]}')`)
  app.show(Interviews, {})
  await settle()
  expect(button('Continue')).toBeTruthy()
})

test('a requirement that repeats the résumé is shown before it is sent, and Cancel sends nothing', async () => {
  // The model wrote this text with the résumé in front of it, so it can hold anything from it.
  two()
  checkFirst({ ...fit.requirements[0], text: 'Cloud migrations such as Project Cedar' })
  app.answers.llm_status = () => ({ ...MODEL, local: false, host: 'example.org' })
  app.show(SendDialog, {})
  await practiseFirst()
  const shown = field('pre').textContent
  expect(shown).toContain('Project Cedar')
  button('Cancel').click()
  await settle()
  expect(app.sent('llm_request')).toHaveLength(0)

  button('Write the questions').click()
  await settle()
  button('Send').click()
  await settle()
  const { body } = app.sent('llm_request')[0].payload as { body: { messages: { content: string }[] } }
  expect(body.messages.map(({ content }) => content)).toEqual([expect.any(String), shown])
})
