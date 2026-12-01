import { invoke } from '@tauri-apps/api/core'

/** `{ bytes }` stores a file's contents; such a column is never returned by `query`. */
export type Param = string | number | boolean | null | { bytes: number[] }

export const query = <Row>(sql: string, params: Param[] = []) =>
  invoke<Row[]>('db_query', { sql, params })

export const execute = (sql: string, params: Param[] = []) =>
  invoke<{ rows_affected: number; last_insert_id: number }>('db_execute', { sql, params })
