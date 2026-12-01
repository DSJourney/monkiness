// Browser preview of the interface with canned data and no desktop shell behind it.
// For looking at layout and design only: nothing is saved.
//
//   npm run dev    then open http://localhost:1420/preview.html
//
// It is not part of the built app, which only includes index.html.

import { mockIPC, mockWindows } from '@tauri-apps/api/mocks'

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)

const application = (id: number, company: string, role: string, location: string) => ({
  id,
  company,
  role,
  location,
  work_mode: 'hybrid',
  url: null,
  channel: 'linkedin',
  referral: id === 2 ? 'Former colleague in the platform team' : null,
  cover_letter: id % 2,
  salary_note: null,
  notes: null,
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

function rows(sql: string, params: unknown[]) {
  if (sql.includes('FROM applications')) return applications
  if (sql.includes('FROM events')) return [...events].reverse()
  if (sql.includes('FROM documents') && params[0] === 1)
    return [{ id: 1, text: description, captured_at: new Date().toISOString() }]
  return []
}

mockWindows('main')
mockIPC((command, payload) => {
  const { sql, params } = (payload ?? {}) as { sql?: string; params?: unknown[] }
  if (command === 'app_info')
    return { data_path: '(browser preview)', schema_version: 1, development: true }
  if (command === 'db_query') return rows(sql ?? '', params ?? [])
  if (command === 'db_execute') return { rows_affected: 0, last_insert_id: 0 }
  return null
})

import('./main')
