import { invoke } from '@tauri-apps/api/core'

export type Param = string | number | boolean | null

export const query = <Row>(sql: string, params: Param[] = []) =>
  invoke<Row[]>('db_query', { sql, params })

export const execute = (sql: string, params: Param[] = []) =>
  invoke<{ rows_affected: number; last_insert_id: number }>('db_execute', { sql, params })
