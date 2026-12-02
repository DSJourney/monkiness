import { execute, query } from './db'

export type Analysis<Result> = {
  model: string | null
  created_at: string
  result: Result
}

type Kind = 'fit_llm' | 'company' | 'learning'

/** The newest stored analysis of one kind for an application, so it can be reread for free. */
export async function latestAnalysis<Result>(
  applicationId: number,
  kind: Kind,
): Promise<Analysis<Result> | null> {
  const rows = await query<{ model: string | null; created_at: string; result_json: string }>(
    `SELECT model, created_at, result_json FROM analyses
     WHERE application_id = ?1 AND kind = ?2 ORDER BY id DESC LIMIT 1`,
    [applicationId, kind],
  )
  const row = rows[0]
  return row ? { model: row.model, created_at: row.created_at, result: JSON.parse(row.result_json) } : null
}

export const saveAnalysis = (
  applicationId: number,
  kind: Kind,
  cvId: number | null,
  model: string,
  result: unknown,
) =>
  execute(
    'INSERT INTO analyses (application_id, kind, cv_id, model, result_json) VALUES (?1, ?2, ?3, ?4, ?5)',
    [applicationId, kind, cvId, model, JSON.stringify(result)],
  )
