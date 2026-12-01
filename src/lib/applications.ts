import { execute, query, type Param } from './db'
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
  notes: string | null
  /** The CV version sent, if recorded. */
  cv_id: number | null
}

export type AppEvent = {
  id: number
  application_id: number
  type: EventType
  occurred_on: string
  label: string | null
  notes: string | null
}

export type Tracked = Application & { events: AppEvent[]; summary: Summary }

type EditableField = Exclude<keyof Application, 'id'>
type EditableEventField = Exclude<keyof AppEvent, 'id' | 'application_id'>

const APPLICATION_COLUMNS =
  'id, company, role, location, work_mode, url, channel, referral, cover_letter, salary_note, notes, cv_id'

/** Every application with its events (newest first) and its derived status. */
export async function loadTracked(today: string, quietDays: number): Promise<Tracked[]> {
  const [applications, events] = await Promise.all([
    query<Application>(`SELECT ${APPLICATION_COLUMNS} FROM applications`),
    query<AppEvent>(
      `SELECT id, application_id, type, occurred_on, label, notes
       FROM events ORDER BY occurred_on DESC, id DESC`,
    ),
  ])
  const byApplication = Map.groupBy(events, (e) => e.application_id)
  return applications.map((application) => {
    const own = byApplication.get(application.id) ?? []
    return { ...application, events: own, summary: summarise(own, today, quietDays) }
  })
}

export async function createApplication(company: string, role: string, appliedOn: string | null) {
  const { last_insert_id: id } = await execute(
    'INSERT INTO applications (company, role) VALUES (?1, ?2)',
    [company, role],
  )
  if (appliedOn) await addEvent(id, 'applied', appliedOn)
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
