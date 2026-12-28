import { execute, executeAll, query, type Param } from './db'
import { fitOf, readFit, type Fit } from './fit'
import { getSetting, setSetting } from './settings'
import { summarise, type EventType, type Summary } from './status'

export const WORK_MODES = ['onsite', 'hybrid', 'remote'] as const
export const CHANNELS = ['linkedin', 'company_site', 'referral', 'recruiter', 'other'] as const

export type Application = {
  id: number
  company: string
  role: string
  location: string | null
  work_mode: (typeof WORK_MODES)[number] | null
  url: string | null
  channel: (typeof CHANNELS)[number] | null
  referral: string | null
  cover_letter: number
  salary_note: string | null
  next_action: string | null
  due_on: string | null
  questions_to_ask: string | null
  notes: string | null
  /** The CV version sent, if recorded. */
  cv_id: number | null
  created_at: string
}

export type AppEvent = {
  id: number
  application_id: number
  type: EventType
  occurred_on: string
  label: string | null
  notes: string | null
}

export type Tracked = Application & {
  events: AppEvent[]
  summary: Summary
  /** From the latest fit check; null until one has been run. */
  fit: Fit | null
}

type EditableField = Exclude<keyof Application, 'id' | 'created_at'>
type EditableEventField = Exclude<keyof AppEvent, 'id' | 'application_id'>

const APPLICATION_COLUMNS =
  'id, company, role, location, work_mode, url, channel, referral, cover_letter, salary_note, next_action, due_on, questions_to_ask, notes, cv_id, created_at'

type FitRow = {
  application_id: number
  result_json: string
  role: string
  company: string
  description: string | null
  cv: string | null
}

/** The score of a stored check; none if the record cannot be read, which must not stop the rest. */
function storedFit(row: FitRow): Fit | null {
  try {
    const result = readFit(JSON.parse(row.result_json))
    return result && fitOf(result, row)
  } catch {
    return null
  }
}

/** Every application with its events (newest first), derived status and match score. */
export async function loadTracked(today: string, quietDays: number): Promise<Tracked[]> {
  const [applications, events, fits] = await Promise.all([
    query<Application>(`SELECT ${APPLICATION_COLUMNS} FROM applications`),
    query<AppEvent>(
      `SELECT id, application_id, type, occurred_on, label, notes
       FROM events ORDER BY occurred_on DESC, id DESC`,
    ),
    // Each application's latest fit check, beside the two documents as they are now.
    query<FitRow>(
      `SELECT f.application_id, f.result_json, a.role, a.company, jd.text AS description, cv.text AS cv
       FROM analyses f
       JOIN applications a ON a.id = f.application_id
       LEFT JOIN documents jd ON jd.kind = 'jd' AND jd.application_id = a.id
       LEFT JOIN documents cv ON cv.id = a.cv_id
       WHERE f.kind = 'fit_llm'
         AND f.id = (SELECT max(id) FROM analyses
                     WHERE application_id = f.application_id AND kind = 'fit_llm')`,
    ),
  ])
  const byApplication = Map.groupBy(events, (e) => e.application_id)
  const fitByApplication = new Map(fits.map((row) => [row.application_id, storedFit(row)]))
  return applications.map((application) => {
    const own = byApplication.get(application.id) ?? []
    return {
      ...application,
      events: own,
      summary: summarise(own, today, quietDays),
      fit: fitByApplication.get(application.id) ?? null,
    }
  })
}

export const listApplicationNames = () =>
  query<{ id: number; company: string; role: string; created_at: string }>(
    'SELECT id, company, role, created_at FROM applications',
  )

export type NewApplication = {
  company: string
  role: string
  location: string | null
  url: string | null
  appliedOn: string | null
  /** The text of the posting, and the page it was read from. */
  description: { text: string; sourceUrl: string } | null
}

/** Adds an application with everything known about it, or fails without adding anything. */
export async function createApplication(added: NewApplication): Promise<number> {
  const { company, role, location, url, appliedOn, description } = added
  // Inside the one change, the newest application is the one just added.
  const newest = '(SELECT max(id) FROM applications)'
  const [{ last_insert_id: id }] = await executeAll([
    {
      sql: 'INSERT INTO applications (company, role, location, url) VALUES (?1, ?2, ?3, ?4)',
      params: [company, role, location, url],
    },
    ...(appliedOn
      ? [
          {
            sql: `INSERT INTO events (application_id, type, occurred_on)
                  VALUES (${newest}, 'applied', ?1)`,
            params: [appliedOn],
          },
        ]
      : []),
    ...(description?.text.trim()
      ? [
          {
            sql: `INSERT INTO documents (kind, application_id, title, text, source_url)
                  VALUES ('jd', ${newest}, ?1, ?2, ?3)`,
            params: [`${role} · ${company}`, description.text, description.sourceUrl],
          },
        ]
      : []),
  ])
  return id
}

// Column names below come from the EditableField types, never from user input.
export const updateApplication = (id: number, field: EditableField, value: Param) =>
  execute(
    `UPDATE applications
     SET ${field} = ?1, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
     WHERE id = ?2`,
    [value, id],
  )

export const completeAction = (id: number) =>
  execute(
    `UPDATE applications SET next_action = NULL, due_on = NULL,
       updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?1`,
    [id],
  )

export const deleteApplication = (id: number) =>
  execute('DELETE FROM applications WHERE id = ?1', [id])

export const addEvent = (applicationId: number, type: EventType, occurredOn: string) =>
  execute('INSERT INTO events (application_id, type, occurred_on) VALUES (?1, ?2, ?3)', [
    applicationId,
    type,
    occurredOn,
  ])

export const updateEvent = (id: number, field: EditableEventField, value: Param) =>
  execute(`UPDATE events SET ${field} = ?1 WHERE id = ?2`, [value, id])

export const deleteEvent = (id: number) => execute('DELETE FROM events WHERE id = ?1', [id])

const QUIET_DAYS_DEFAULT = 30

export const getQuietDays = async () => Number(await getSetting('quiet_days')) || QUIET_DAYS_DEFAULT

export const setQuietDays = (days: number) => setSetting('quiet_days', String(days))
