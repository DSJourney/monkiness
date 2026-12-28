import { execute, executeAll, query } from './db'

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
  if (!text.trim()) {
    await execute("DELETE FROM documents WHERE kind = 'jd' AND application_id = ?1", [applicationId])
    return
  }
  // One change, so that two saves close together cannot both find none and add one each.
  await executeAll([
    {
      sql: "UPDATE documents SET text = ?2 WHERE kind = 'jd' AND application_id = ?1",
      params: [applicationId, text],
    },
    {
      sql: `INSERT INTO documents (kind, application_id, title, text)
            SELECT 'jd', ?1, ?2, ?3 WHERE NOT EXISTS
              (SELECT 1 FROM documents WHERE kind = 'jd' AND application_id = ?1)`,
      params: [applicationId, title, text],
    },
  ])
}

/**
 * Saves a description fetched from an application's link, with the page it came from. A page
 * takes a while to arrive: if by then the application has a description or another link, the
 * text is not saved and the answer is false.
 */
export async function saveFetchedDescription(
  applicationId: number,
  title: string,
  text: string,
  link: string,
  sourceUrl: string,
): Promise<boolean> {
  const { rows_affected } = await execute(
    `INSERT INTO documents (kind, application_id, title, text, source_url)
     SELECT 'jd', id, ?2, ?3, ?5 FROM applications
     WHERE id = ?1 AND url = ?4 AND NOT EXISTS
       (SELECT 1 FROM documents WHERE kind = 'jd' AND application_id = ?1)`,
    [applicationId, title, text, link, sourceUrl],
  )
  return rows_affected > 0
}
