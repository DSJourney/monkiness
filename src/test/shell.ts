/// <reference types="node" />
// Stands in for the app shell when a test mounts a whole view: a real SQLite database in
// memory, built from the app's own migrations, and answers the test hands out itself, so
// that something else can happen while the view is waiting for one.

import { clearMocks, mockIPC, mockWindows } from '@tauri-apps/api/mocks'
import { mount, unmount, type Component } from 'svelte'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

const migrations = import.meta.glob<string>('../../src-tauri/migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
})

type Statement = { sql: string; params: SQLInputValue[] }
type Call = { command: string; payload: Record<string, unknown> }

export const MODEL = {
  base_url: 'http://localhost:11434/v1',
  model: 'test-model',
  host: 'localhost:11434',
  local: true, // so that nothing asks before sending
  key_saved: false,
}

export function shell() {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON')
  for (const path of Object.keys(migrations).sort()) db.exec(migrations[path])

  const calls: Call[] = []
  // Requests that wait for the test: a model's answer, a web page.
  const waiting: { command: string; resolve: (value: unknown) => void; reject: (reason: unknown) => void }[] = []
  // What a command answers at once, for the test to add to.
  const answers: Record<string, (payload: Record<string, unknown>) => unknown> = {
    llm_status: () => MODEL,
    app_info: () => ({ data_path: '', schema_version: 4, development: false }),
    outbound_log: () => [],
    page_sites: () => [],
  }

  const run = ({ sql, params }: Statement) => {
    const { changes, lastInsertRowid } = db.prepare(sql).run(...params.map(plain))
    return { rows_affected: Number(changes), last_insert_id: Number(lastInsertRowid) }
  }
  const plain = (value: SQLInputValue) => (typeof value === 'boolean' ? Number(value) : value)

  mockWindows('main')
  mockIPC((command, payload) => {
    const given = (payload ?? {}) as Record<string, unknown>
    calls.push({ command, payload: given })
    if (command === 'db_query') {
      const { sql, params } = given as Statement
      return db.prepare(sql).all(...params.map(plain))
    }
    if (command === 'db_execute') return run(given as Statement)
    if (command === 'db_execute_all') {
      db.exec('BEGIN')
      try {
        const done = (given.statements as Statement[]).map(run)
        db.exec('COMMIT')
        return done
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    }
    if (command === 'llm_request' || command === 'page_fetch')
      return new Promise((resolve, reject) => waiting.push({ command, resolve, reject }))
    return answers[command]?.(given) ?? null
  })

  const mounted: object[] = []
  return {
    db,
    calls,
    answers,
    waiting,
    /** Runs SQL directly, as preparation or to look at what was stored. */
    rows: (sql: string, ...params: SQLInputValue[]) =>
      db.prepare(sql).all(...params) as Record<string, never>[],
    sent: (command: string) => calls.filter((call) => call.command === command),
    /** Answers the oldest request still waiting, as a model would. */
    reply(answer: unknown) {
      waiting.shift()!.resolve({
        choices: [{ message: { content: typeof answer === 'string' ? answer : JSON.stringify(answer) } }],
      })
    },
    show<Props extends Record<string, unknown>>(view: Component<Props>, props: Props) {
      const target = document.body.appendChild(document.createElement('div'))
      const instance = mount(view, { target, props })
      mounted.push(instance)
      return { target, leave: () => unmount(instance) }
    },
    close() {
      document.body.replaceChildren()
      clearMocks()
      db.close()
    },
  }
}

/** Lets everything that is ready to happen, happen. */
export async function settle() {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setTimeout(resolve))
}

/** The button with exactly this label. */
export function button(label: string, within: ParentNode = document) {
  const found = [...within.querySelectorAll('button')].find(
    (candidate) => candidate.textContent?.trim() === label,
  )
  if (!found) throw new Error(`No button "${label}"`)
  return found
}

/** Types into a field as a person would: the text, then leaving the field. */
export function type(field: HTMLInputElement | HTMLTextAreaElement, text: string) {
  field.value = text
  field.dispatchEvent(new Event('input', { bubbles: true }))
  field.dispatchEvent(new Event('change', { bubbles: true }))
}
