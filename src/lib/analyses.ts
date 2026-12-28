import { execute, query } from './db'
import { t } from './text'

export type Analysis<Result> = {
  model: string | null
  created_at: string
  result: Result
}

type Kind = 'fit_llm' | 'company' | 'skills'

/**
 * An application as it was when a request about it started. Its number alone would not do:
 * SQLite gives the number of a deleted application to the next one, and an import brings
 * other applications under the same numbers.
 */
export type Subject = { id: number; created_at: string }

/** Turns stored JSON into a result, or null where it is not one: damage must not spread. */
type Read<Result> = (value: unknown) => Result | null

function parsed<Result>(json: string, read: Read<Result>): Result | null {
  try {
    return read(JSON.parse(json))
  } catch {
    return null
  }
}

/**
 * The newest stored analysis of one kind, so it can be reread for free: for one application,
 * or with `null` the one that covers them all.
 */
export async function latestAnalysis<Result>(
  applicationId: number | null,
  kind: Kind,
  read: Read<Result>,
): Promise<Analysis<Result> | null> {
  const rows = await query<{ model: string | null; created_at: string; result_json: string }>(
    `SELECT model, created_at, result_json FROM analyses
     WHERE application_id IS ?1 AND kind = ?2 ORDER BY id DESC LIMIT 1`,
    [applicationId, kind],
  )
  const row = rows[0]
  const result = row && parsed(row.result_json, read)
  return result ? { model: row.model, created_at: row.created_at, result } : null
}

/** The newest analysis of one kind for every application that has one. */
export async function latestOfEach<Result>(
  kind: Kind,
  read: Read<Result>,
): Promise<{ applicationId: number; cvId: number | null; result: Result }[]> {
  const rows = await query<{ application_id: number; cv_id: number | null; result_json: string }>(
    `SELECT application_id, cv_id, result_json FROM analyses a
     WHERE kind = ?1 AND application_id IS NOT NULL
       AND id = (SELECT max(id) FROM analyses
                 WHERE application_id = a.application_id AND kind = ?1)`,
    [kind],
  )
  return rows.flatMap((row) => {
    const result = parsed(row.result_json, read)
    return result ? [{ applicationId: row.application_id, cvId: row.cv_id, result }] : []
  })
}

/**
 * Saves an analysis of one application, or with several of all of them together. A model can
 * take minutes to answer; if an application it is about has gone by then, this fails.
 */
export async function saveAnalysis(
  kind: Kind,
  about: Subject[],
  cvId: number | null,
  model: string,
  result: unknown,
) {
  const { rows_affected } = await execute(
    `INSERT INTO analyses (application_id, kind, cv_id, model, result_json)
     SELECT ?1, ?2, ?3, ?4, ?5
     WHERE (SELECT count(*) FROM json_each(?6) s JOIN applications a
              ON a.id = s.value ->> 'id' AND a.created_at = s.value ->> 'created_at')
           = json_array_length(?6)`,
    [
      kind === 'skills' ? null : about[0].id,
      kind,
      cvId,
      model,
      JSON.stringify(result),
      JSON.stringify(about.map(({ id, created_at }) => ({ id, created_at }))),
    ],
  )
  if (!rows_affected) throw new Error(t('analysis.gone'))
}
