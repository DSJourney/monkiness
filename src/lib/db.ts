import { invoke } from '@tauri-apps/api/core'

/** `{ bytes }` stores a file's contents; such a column is never returned by `query`. */
export type Param = string | number | boolean | null | { bytes: number[] }

export const query = <Row>(sql: string, params: Param[] = []) =>
  invoke<Row[]>('db_query', { sql, params })

type Executed = { rows_affected: number; last_insert_id: number }

export const execute = (sql: string, params: Param[] = []) =>
  invoke<Executed>('db_execute', { sql, params })

/** Runs several statements as one change: all of them take effect, or none does. */
export const executeAll = (statements: { sql: string; params: Param[] }[]) =>
  invoke<Executed[]>('db_execute_all', { statements })
