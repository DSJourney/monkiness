import { execute, query } from './db'

export type Analysis<Result> = {
  model: string | null
  created_at: string
  result: Result
}

type Kind = 'fit_llm' | 'company' | 'skills'

/**
 * The newest stored analysis of one kind, so it can be reread for free: for one application,
 * or with `null` the one that covers them all.
 */
export async function latestAnalysis<Result>(
  applicationId: number | null,
  kind: Kind,
): Promise<Analysis<Result> | null> {
  const rows = await query<{ model: string | null; created_at: string; result_json: string }>(
    `SELECT model, created_at, result_json FROM analyses
     WHERE application_id IS ?1 AND kind = ?2 ORDER BY id DESC LIMIT 1`,
    [applicationId, kind],
  )
  const row = rows[0]
  return row ? { model: row.model, created_at: row.created_at, result: JSON.parse(row.result_json) } : null
}

/** The newest analysis of one kind for every application that has one. */
export async function latestOfEach<Result>(
  kind: Kind,
): Promise<{ applicationId: number; cvId: number | null; result: Result }[]> {
  const rows = await query<{ application_id: number; cv_id: number | null; result_json: string }>(
    `SELECT application_id, cv_id, result_json FROM analyses a
     WHERE kind = ?1 AND application_id IS NOT NULL
       AND id = (SELECT max(id) FROM analyses
                 WHERE application_id = a.application_id AND kind = ?1)`,
    [kind],
  )
  return rows.map((row) => ({
    applicationId: row.application_id,
    cvId: row.cv_id,
    result: JSON.parse(row.result_json),
  }))
}

export const saveAnalysis = (
  applicationId: number | null,
  kind: Kind,
  cvId: number | null,
  model: string,
  result: unknown,
) =>
  execute(
    'INSERT INTO analyses (application_id, kind, cv_id, model, result_json) VALUES (?1, ?2, ?3, ?4, ?5)',
    [applicationId, kind, cvId, model, JSON.stringify(result)],
  )
