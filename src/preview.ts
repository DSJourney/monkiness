// Browser preview of the interface with canned data and no desktop shell behind it.
// For looking at layout and design only: nothing is saved.
//
//   npm run dev    then open http://localhost:1420/preview.html
//
// It is not part of the built app, which only includes index.html.

import { mockIPC, mockWindows } from '@tauri-apps/api/mocks'
import { fingerprint } from './lib/fit'

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)

const application = (id: number, company: string, role: string, location: string) => ({
  id,
  company,
  role,
  location,
  work_mode: 'hybrid',
  url:
    id === 2
      ? 'https://www.careers.example.com/jobs/analytics-lead'
      : id === 3
        ? 'https://jobs.example.org/plain/product-analyst'
        : null,
  channel: 'linkedin',
  referral: id === 2 ? 'Former colleague in the platform team' : null,
  cover_letter: id % 2,
  salary_note: null,
  next_action: id === 1 ? 'Prepare questions for the team' : id === 2 ? 'Discuss the offer' : null,
  due_on: id === 1 ? daysAgo(0) : id === 2 ? daysAgo(-2) : null,
  questions_to_ask: id === 1 ? 'How does the team choose experiments?' : null,
  preference_check: null,
  notes: null,
  cv_id: id === 1 ? 1 : null,
  created_at: '2030-01-07T09:00:00Z',
})

const applications = [
  application(1, 'Northwind Labs', 'Senior Data Analyst', 'Lisbon'),
  application(2, 'Acme Robotics', 'Analytics Lead', 'Remote'),
  application(3, 'Borealis Health', 'Product Analyst', 'Dublin'),
  application(4, 'Cobalt Systems', 'BI Manager', 'Amsterdam'),
  application(5, 'Evergreen Bank', 'Head of Insights', 'Zurich'),
]

const events = (
  [
    [1, 'applied', 12, null],
    [1, 'screen', 6, null],
    [1, 'interview', 1, 'Round 1, hiring manager'],
    [2, 'applied', 20, null],
    [2, 'offer', 2, null],
    [3, 'applied', 25, null],
    [3, 'rejected', 15, null],
    [4, 'applied', 45, null],
  ] as const
).map(([application_id, type, days, label], index) => ({
  id: index + 1,
  application_id,
  type,
  occurred_on: daysAgo(days),
  label,
  notes: null,
}))

const description = `# About the role
You will join a team of six analysts and report to the **head of data**.

# What you will do
- Own reporting for the commercial team, from data model to dashboard
- Run experiments with product managers and explain the results *plainly*
- Mentor two junior analysts

# What we are looking for
- **5+ years** in analytics or data science
- Strong **SQL** and one of Python or R
- Comfortable presenting to senior stakeholders

# How to apply
1. Send your CV
2. A 30-minute call with the recruiter`

// Shaped like text straight out of a PDF, so "Tidy up" has something to do.
const cv = `ALEX EXAMPLE
Senior Data Analyst
EXPERIENCE
Northwind Labs – Lisbon (2022 – 2026)
• Built dashboards and reporting in Looker and SQL for commercial teams and
presented them to senior stakeholders
• Ran experiments with product managers
• Mentored junior analysts
EDUCATION
Exchange Program (Statistics & Economics) – Example University –
Springfield (2011)
COMPUTING SKILLS
SQL: Advanced (PostgreSQL)
R: Advanced
dbt: Intermediate`

const earlier = (requirements: [text: string, status: string][], inputs: string) =>
  JSON.stringify({
    summary: 'An earlier check, here to show the Fit column and the skills ranking.',
    requirements: requirements.map(([text, status], index) => ({
      id: `r${index + 1}`,
      text,
      kind: 'must_have',
      status,
      evidence: '',
      note: '',
    })),
    suggestions: [],
    warnings: [],
    inputs,
  })

type Stored = {
  application_id: number | null
  cv_id?: number
  kind: string
  model: string
  created_at: string
  result_json: string
  description?: string
  cv?: string
}

// The latest fit check per application, beside the documents as they are now. The second
// was run on documents that have changed since, so its score shows as out of date.
const analyses: Stored[] = [
  {
    application_id: 2,
    cv_id: 1,
    kind: 'fit_llm',
    model: 'mistral-medium-latest',
    created_at: new Date().toISOString(),
    result_json: earlier(
      [
        ['Strong SQL', 'met'],
        ['Stakeholder communication', 'met'],
        ['Experience with AWS or GCP', 'partial'],
        ['Data modelling with dbt', 'missing'],
      ],
      fingerprint('posting', 'cv'),
    ),
    description: 'posting',
    cv: 'cv',
  },
  {
    application_id: 3,
    cv_id: 2,
    kind: 'fit_llm',
    model: 'mistral-medium-latest',
    created_at: new Date().toISOString(),
    result_json: earlier(
      [
        ['Experimentation and A/B testing', 'met'],
        ['Cloud data warehouses such as BigQuery', 'missing'],
        ['7+ years of experience', 'missing'],
      ],
      fingerprint('posting', 'cv'),
    ),
    description: 'posting, edited since',
    cv: 'cv',
  },
]

// Job descriptions by application, so that one fetched or pasted in the preview shows.
const descriptions = new Map([[1, description]])

const fitChecks = () =>
  analyses.flatMap((analysis) => {
    const about = applications.find(({ id }) => id === analysis.application_id)
    return analysis.kind === 'fit_llm' && about
      ? [{ ...analysis, role: about.role, company: about.company }]
      : []
  })

let preferences = JSON.stringify([
  { text: 'Mentor junior analysts', importance: 'important', included: true },
  { text: 'Remote work', importance: 'essential', included: true },
])

function rows(sql: string, params: unknown[]) {
  if (sql.includes('FROM interviews'))
    return [...interviews].filter((i) => !params[0] || i.application_id === params[0]).reverse().map((item) => {
      const { company, role, created_at } = applications.find(({ id }) => id === item.application_id)!
      return { ...item, company, role, application_created_at: created_at }
    })
  if (sql.includes('FROM analyses f') || sql.includes('application_id IS NOT NULL'))
    return fitChecks()
  if (sql.includes('FROM analyses'))
    return analyses.filter(
      (analysis) => analysis.application_id === params[0] && analysis.kind === params[1],
    )
  if (sql.includes('FROM settings') && params[0] === 'preferences') return [{ value: preferences }]
  if (sql.startsWith('SELECT preference_check')) return applications.filter((a) => a.id === params[0])
  if (sql.startsWith('SELECT title, text FROM documents'))
    return params[0] === 1 ? [{ title: 'cv-december.pdf', text: cv }] : []
  if (sql.includes('FROM settings') && params[0] === 'llm_prices')
    return [{ value: JSON.stringify({ model: 'mistral-medium-latest', input: 0.5, output: 1.5 }) }]
  if (sql.includes("d.kind = 'cv'"))
    return [
      { id: 1, title: 'cv-december.pdf', captured_at: new Date().toISOString(), has_file: 1, used_by: 1 },
      { id: 2, title: 'Résumé, shorter version', captured_at: new Date().toISOString(), has_file: 0, used_by: 0 },
    ]
  if (sql.startsWith('SELECT text FROM documents')) return [{ text: cv }]
  if (sql.includes('FROM applications')) return applications
  if (sql.includes('FROM events')) return [...events].reverse()
  if (sql.includes("kind = 'jd'") && descriptions.has(Number(params[0])))
    return [
      { id: params[0], text: descriptions.get(Number(params[0])), captured_at: new Date().toISOString() },
    ]
  return []
}

const fit = {
  summary:
    'A solid match on the analytical core, with one clear gap: the posting asks for Python and the résumé only shows R.',
  requirements: [
    { text: '5+ years in analytics or data science', kind: 'must_have', status: 'met', evidence: 'Senior Data Analyst', note: 'Seniority implies the years, though no dates are quoted.' },
    { text: 'Strong SQL', kind: 'must_have', status: 'met', evidence: 'SQL: Advanced (PostgreSQL)', note: '' },
    { text: 'Python or R', kind: 'must_have', status: 'partial', evidence: 'R: Advanced', note: 'R is covered; Python is not mentioned.' },
    { text: 'Comfortable presenting to senior stakeholders', kind: 'must_have', status: 'met', evidence: 'presented them to senior stakeholders', note: '' },
    { text: 'Mentor two junior analysts', kind: 'responsibility', status: 'met', evidence: 'Led a team of forty analysts', note: '' },
    { text: 'Run experiments with product managers', kind: 'responsibility', status: 'met', evidence: 'Ran experiments with product managers', note: '' },
  ],
  suggestions: [
    { kind: 'ask', where: 'Computing skills', current: '', proposed: 'Have you used Python at work, even occasionally? If so, add it with one concrete example.', why: 'The posting names Python first.' },
    { kind: 'quantify', where: 'Experience', current: 'Mentored junior analysts', proposed: 'Mentored two junior analysts through their first year', why: 'The posting asks for exactly this.' },
  ],
  warnings: [],
}

// Stands in for the model on a skills request: groups the listed requirements by a few key
// words, leaves out the ones about years, and names one reference that does not exist. Of
// the requirements it is asked to judge, it finds the first covered, with a real quote, and
// the second too, with a quote that is not in the résumé.
function grouping(listed: string) {
  const groups = new Map<string, string[]>()
  for (const [, ref, text] of listed.matchAll(/^(r\d+): (.*)$/gm)) {
    if (/years/i.test(text)) continue
    const name = /aws|gcp|azure|cloud|bigquery/i.test(text)
      ? 'Cloud platforms'
      : /python| r$/i.test(text)
        ? 'Python and R'
        : /sql/i.test(text)
          ? 'SQL'
          : /stakeholder|presenting/i.test(text)
            ? 'Stakeholder communication'
            : text
    groups.set(name, [...(groups.get(name) ?? []), ref])
  }
  const skills = [...groups].map(([name, requirements]) => ({ name, requirements }))
  skills[0]?.requirements.push('r99')
  const [first, second] = /<judge>(.*)<\/judge>/.exec(listed)?.[1].split(', ') ?? []
  const covered = [
    ...(first ? [{ requirement: first, evidence: 'Ran experiments with product managers' }] : []),
    ...(second ? [{ requirement: second, evidence: 'Certified cloud architect' }] : []),
  ]
  return { skills, covered }
}

// A career page as a site would serve it, with the job data search engines read.
const careerPage = `<html><head><script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'JobPosting',
  title: 'Analytics Lead',
  hiringOrganization: { name: 'Acme Robotics' },
  jobLocation: { address: { addressLocality: 'Porto', addressCountry: 'Portugal' } },
  description:
    '<h2>The role</h2><p>Lead a team of <strong>four analysts</strong> and own reporting for operations.</p><h2>What we are looking for</h2><ul><li>Strong SQL</li><li>Stakeholder communication</li><li>Experience with AWS or GCP</li></ul>',
})}</script></head><body><main>Loading…</main></body></html>`

// A page without that data, as an older site would serve it: any link with "plain" in it.
const plainPage = `<body><nav>Home · Jobs · About</nav><main>
  <p>Jobs at Borealis Health</p><p>Get job alerts by email</p>
  <h1>Product Analyst</h1><p>Dublin</p>
  <p>You will work with product managers to measure what we ship, design experiments and explain the results plainly to people who do not read charts for a living.</p>
  <ul><li>Experimentation and A/B testing</li><li>Cloud data warehouses such as BigQuery</li></ul>
  <p>To apply, send a résumé and a short note.</p>
  <h2>Similar jobs</h2><p>Data Engineer · Research Analyst · Finance Analyst</p>
</main><footer>Privacy · Cookies</footer></body>`

// Stands in for the model when asked to find the posting in such a page.
function pointers(numbered: string) {
  const at = (words: string) => Number(new RegExp(`^(\\d+)\\| .*${words}`, 'm').exec(numbered)?.[1])
  return {
    title: 'Product Analyst',
    company: 'Borealis Health',
    location: 'Cork', // not what the page says, so the app drops it
    first_line: at('# Product Analyst'),
    last_line: at('To apply'),
  }
}

// Stands in for the model on an interview: a closed and an open question per requirement,
// every second closed one with two right options, and marks that quote the first sentence
// of an answer for the first criterion and the second, if there is one, for the next.
function questions(sent: string) {
  return {
    questions: [...sent.matchAll(/^(r\d+): (.*)$/gm)].flatMap(([, requirement, text], index) => [
      {
        requirement,
        format: index % 2 ? 'multiple' : 'choice',
        question: `A colleague asks where to begin with "${text}". What do you suggest first?`,
        options: [
          'Agree on the decision it should support',
          'Pick the tool the team already pays for',
          'Copy the approach of another team',
          'Wait until all the data is complete',
        ],
        right: [
          'Agree on the decision it should support',
          ...(index % 2 ? ['Pick the tool the team already pays for'] : []),
        ],
        explanation: 'The decision sets what is worth measuring. Starting from the tool skips that.',
        criteria: [],
      },
      {
        requirement,
        format: 'open',
        question: `Tell me about a time when "${text}" mattered in your work.`,
        options: [],
        right: [],
        explanation: 'Name the situation, what you did yourself, and what changed as a result.',
        criteria: ['Describes a concrete situation', 'Says what you did yourself', 'Gives a result'],
      },
    ]),
  }
}

const marking = (sent: string) => ({
  marks: [...sent.matchAll(/<item id="(q\d+)">[\s\S]*?<answer>\n([\s\S]*?)\n<\/answer>/g)].map(
    ([, item, answer]) => ({
      item,
      quotes: [...answer.split(/(?<=\.)\s+/), 'words that were never said'].slice(0, 2).concat(''),
      feedback: 'The situation is clear. Say what you did yourself, and finish with a number.',
    }),
  ),
})

const interviews: { id: number; application_id: unknown; model: unknown; content_json: unknown; created_at: string }[] = []

const sites = ['careers.example.com']

/** Keeps the few changes the preview shows again: interviews, descriptions and analyses. */
function run(sql: string, params: unknown[]) {
  const done = { rows_affected: 1, last_insert_id: 0 }
  if (sql.includes('INTO settings') && params[0] === 'preferences') preferences = String(params[1])
  if (sql.startsWith('UPDATE applications')) {
    const completed = sql.includes('next_action = NULL')
    const row = applications.find((a) => a.id === params[completed ? 0 : 1])
    const field = /SET (\w+) =/.exec(sql)?.[1]
    if (row && field) Object.assign(row, completed ? { next_action: null, due_on: null } : { [field]: params[0] })
  }
  if (sql.startsWith('INSERT INTO interviews')) {
    const [application_id, model, content_json] = params
    const id = interviews.length + 1
    interviews.push({ id, application_id, model, content_json, created_at: new Date().toISOString() })
    return { ...done, last_insert_id: id }
  }
  if (sql.startsWith('UPDATE interviews'))
    interviews.find(({ id }) => id === params[1])!.content_json = params[0]
  if (sql.startsWith('DELETE FROM interviews'))
    interviews.splice(interviews.findIndex(({ id }) => id === params[0]), 1)
  if (sql.includes("SELECT 'jd'")) descriptions.set(Number(params[0]), String(params[2]))
  if (sql.includes('INTO analyses')) {
    const [application_id, kind] = params as [number | null, string]
    const index = analyses.findIndex(
      (analysis) => analysis.application_id === application_id && analysis.kind === kind,
    )
    analyses.splice(index < 0 ? analyses.length : index, 1, {
      application_id,
      kind,
      model: String(params[3]),
      created_at: new Date().toISOString(),
      result_json: String(params[4]),
      description,
      cv,
    })
  }
  return done
}

mockWindows('main')
mockIPC((command, payload) => {
  const { sql, params, statements, purpose, body, site, url } = (payload ?? {}) as {
    url?: string
    sql?: string
    params?: unknown[]
    statements?: { sql: string; params: unknown[] }[]
    purpose?: string
    site?: string
    body?: { messages: { content: string }[] }
  }
  if (command === 'app_info')
    return { data_path: '(browser preview)', schema_version: 4, development: true }
  if (command === 'db_query') return rows(sql ?? '', params ?? [])
  if (command === 'llm_status')
    return { base_url: 'https://api.mistral.ai/v1', model: 'mistral-medium-latest', host: 'api.mistral.ai', local: false, key_saved: true }
  if (command === 'llm_request') {
    const sent = body?.messages.at(-1)?.content ?? ''
    const stand = { skills: grouping, extract: pointers, interview: questions, marking,
      preferences: () => ({ checks: [
        { item: 1, verdict: 'meets', quote: 'Mentor two junior analysts' },
        { item: 2, verdict: 'unknown', quote: '' },
      ] }),
    }
    const answer = stand[purpose as keyof typeof stand]?.(sent) ?? fit
    return new Promise((resolve) =>
      setTimeout(
        () =>
          resolve({
            choices: [{ message: { content: JSON.stringify(answer) } }],
            usage: { prompt_tokens: 2140, completion_tokens: 870 },
          }),
        1500,
      ),
    )
  }
  if (command === 'page_fetch')
    return new Promise((resolve) =>
      setTimeout(() => resolve({ url, html: url?.includes('plain') ? plainPage : careerPage }), 800),
    )
  if (command === 'page_sites') return [...sites]
  if (command === 'page_forget') return void sites.splice(sites.indexOf(site ?? ''), 1)
  if (command === 'outbound_log')
    return [{ at: Math.floor(Date.now() / 1000) - 120, service: 'page', purpose: 'posting', host: 'careers.example.com', bytes_sent: 52, outcome: 'ok' }, { at: Math.floor(Date.now() / 1000) - 600, service: 'llm', purpose: 'fit', host: 'api.mistral.ai', bytes_sent: 6200, outcome: 'ok' }]
  if (command === 'db_execute') return run(sql ?? '', params ?? [])
  if (command === 'db_execute_all')
    return statements?.map((statement) => run(statement.sql, statement.params))
  return null
})

import('./main')
