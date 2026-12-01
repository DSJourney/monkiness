import { execute, query } from './db'
import { pdfToText } from './pdf'
import { tidyText } from './tidy'

export type Cv = {
  id: number
  title: string
  captured_at: string
  /** 1 when the original file was kept (a PDF). */
  has_file: number
  /** How many applications record this version as the one sent. */
  used_by: number
}

export const listCvs = () =>
  query<Cv>(
    `SELECT d.id, d.title, d.captured_at, d.raw IS NOT NULL AS has_file,
            (SELECT count(*) FROM applications a WHERE a.cv_id = d.id) AS used_by
     FROM documents d WHERE d.kind = 'cv' ORDER BY d.id DESC`,
  )

export async function getCvText(id: number): Promise<string> {
  const rows = await query<{ text: string }>('SELECT text FROM documents WHERE id = ?1', [id])
  return rows[0]?.text ?? ''
}

export async function addCv(title: string, text: string, pdf?: Uint8Array): Promise<number> {
  const { last_insert_id } = await execute(
    "INSERT INTO documents (kind, title, text, raw, mime) VALUES ('cv', ?1, ?2, ?3, ?4)",
    [title, text, pdf ? { bytes: Array.from(pdf) } : null, pdf ? 'application/pdf' : null],
  )
  return last_insert_id
}

/** Imports a PDF, Markdown or text file as a new version. A PDF is kept as the original too. */
export async function importCv(file: File): Promise<number> {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
  if (!isPdf) return addCv(file.name, await file.text())
  const data = await file.arrayBuffer()
  // The reader takes ownership of the buffer it is given, so it gets a copy.
  return addCv(file.name, tidyText(await pdfToText(data.slice(0))), new Uint8Array(data))
}

export const updateCv = (id: number, field: 'title' | 'text', value: string) =>
  execute(`UPDATE documents SET ${field} = ?1 WHERE id = ?2 AND kind = 'cv'`, [value, id])

/** Fails while an application still records this version as the one sent. */
export const deleteCv = (id: number) =>
  execute("DELETE FROM documents WHERE id = ?1 AND kind = 'cv'", [id])
