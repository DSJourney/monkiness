import { execute, query } from './db'
import type { Interview } from './interview'

export type StoredInterview = {
  id: number
  /** The application it was written for, with its names as they are now. */
  application_id: number
  company: string
  role: string
  model: string | null
  created_at: string
  content: Interview
}

/** Every practice interview, for whichever application, newest first. */
export async function listInterviews(): Promise<StoredInterview[]> {
  const rows = await query<Omit<StoredInterview, 'content'> & { content_json: string }>(
    `SELECT i.id, i.application_id, a.company, a.role, i.model, i.created_at, i.content_json
     FROM interviews i JOIN applications a ON a.id = i.application_id ORDER BY i.id DESC`,
  )
  return rows.map(({ content_json, ...row }) => ({ ...row, content: JSON.parse(content_json) }))
}

export async function addInterview(
  applicationId: number,
  model: string | null,
  content: Interview,
): Promise<number> {
  const { last_insert_id } = await execute(
    'INSERT INTO interviews (application_id, model, content_json) VALUES (?1, ?2, ?3)',
    [applicationId, model, JSON.stringify(content)],
  )
  return last_insert_id
}

export const saveInterview = (id: number, content: Interview) =>
  execute('UPDATE interviews SET content_json = ?1 WHERE id = ?2', [JSON.stringify(content), id])

export const deleteInterview = (id: number) =>
  execute('DELETE FROM interviews WHERE id = ?1', [id])
