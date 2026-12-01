import { execute, query } from './db'

export type JobDescription = { id: number; text: string; captured_at: string }

/** The description saved for an application, as lightly formatted text (see richtext.ts). */
export async function getJobDescription(applicationId: number): Promise<JobDescription | null> {
  const rows = await query<JobDescription>(
    `SELECT id, text, captured_at FROM documents
     WHERE kind = 'jd' AND application_id = ?1 ORDER BY id DESC LIMIT 1`,
    [applicationId],
  )
  return rows[0] ?? null
}

/** Saves the description; saving empty text removes it. The capture date is the first save. */
export async function saveJobDescription(applicationId: number, title: string, text: string) {
  const existing = await getJobDescription(applicationId)
  if (!text.trim()) {
    if (existing) await execute('DELETE FROM documents WHERE id = ?1', [existing.id])
  } else if (existing) {
    await execute('UPDATE documents SET text = ?1 WHERE id = ?2', [text, existing.id])
  } else {
    await execute(
      "INSERT INTO documents (kind, application_id, title, text) VALUES ('jd', ?1, ?2, ?3)",
      [applicationId, title, text],
    )
  }
}
