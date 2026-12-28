import type { Subject } from './analyses'
import { execute, query } from './db'
import type { Interview } from './interview'
import { t } from './text'

export type StoredInterview = {
  id: number
  /** The application it was written for, with its names as they are now. */
  application_id: number
  application_created_at: string
  company: string
  role: string
  model: string | null
  created_at: string
  content: Interview
}

/** Practice interviews, optionally for just one application, newest first. */
export async function listInterviews(applicationId: number | null = null): Promise<StoredInterview[]> {
  const rows = await query<Omit<StoredInterview, 'content'> & { content_json: string }>(
    `SELECT i.id, i.application_id, a.created_at AS application_created_at, a.company, a.role,
            i.model, i.created_at, i.content_json
     FROM interviews i JOIN applications a ON a.id = i.application_id
     WHERE ?1 IS NULL OR i.application_id = ?1 ORDER BY i.id DESC`,
    [applicationId],
  )
  return rows.flatMap(({ content_json, ...row }) => {
    const content = readInterview(content_json)
    return content ? [{ ...row, content }] : []
  })
}

/** A stored interview, or null if the record is damaged: the others are still listed. */
function readInterview(json: string): Interview | null {
  try {
    const content = JSON.parse(json) as Interview | null
    return Array.isArray(content?.questions) ? content : null
  } catch {
    return null
  }
}

/** Saves a new interview; fails if the application it was written for has gone by now. */
export async function addInterview(
  application: Subject,
  model: string | null,
  content: Interview,
): Promise<number> {
  const { last_insert_id, rows_affected } = await execute(
    `INSERT INTO interviews (application_id, model, content_json)
     SELECT id, ?2, ?3 FROM applications WHERE id = ?1 AND created_at = ?4`,
    [application.id, model, JSON.stringify(content), application.created_at],
  )
  if (!rows_affected) throw new Error(t('analysis.gone'))
  return last_insert_id
}

export const saveInterview = (id: number, content: Interview) =>
  execute('UPDATE interviews SET content_json = ?1 WHERE id = ?2', [JSON.stringify(content), id])

/**
 * Saves an interview with its new marks, but only over the version that was sent to be
 * marked: anything written since is newer than what the marks are about.
 */
export async function saveMarked(id: number, marked: Interview, sent: Interview) {
  const { rows_affected } = await execute(
    'UPDATE interviews SET content_json = ?1 WHERE id = ?2 AND content_json = ?3',
    [JSON.stringify(marked), id, JSON.stringify(sent)],
  )
  if (!rows_affected) throw new Error(t('interview.changedMeanwhile'))
}

export const deleteInterview = (id: number) =>
  execute('DELETE FROM interviews WHERE id = ?1', [id])
