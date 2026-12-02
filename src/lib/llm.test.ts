// @vitest-environment happy-dom
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks'
import { afterEach, expect, test } from 'vitest'
import { askJson, costOf, usageOf } from './llm'
import type { Schema } from './schema'

const SCHEMA: Schema = {
  type: 'object',
  additionalProperties: false,
  required: ['ok'],
  properties: { ok: { type: 'string' } },
}

/** Stands in for the app shell: answers each request with the next reply in turn. */
function provider(replies: { content: string; usage?: object }[]) {
  let sent = 0
  mockIPC((command) => {
    if (command !== 'llm_request') return null
    const { content, usage } = replies[sent++]
    return { choices: [{ message: { content } }], usage }
  })
  return () => sent
}

afterEach(clearMocks)

test('token counts are read from the answer, and are zero when the provider sends none', () => {
  const answer = { usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 } }
  expect(usageOf(answer)).toEqual({ input: 120, output: 30 })
  expect(usageOf({ choices: [] })).toEqual({ input: 0, output: 0 })
})

test('a good answer comes back with what it cost', async () => {
  provider([{ content: '{"ok":"yes"}', usage: { prompt_tokens: 100, completion_tokens: 10 } }])
  expect(await askJson('test', [], 'answer', SCHEMA)).toEqual({
    answer: { ok: 'yes' },
    usage: { input: 100, output: 10 },
  })
})

test('an answer that had to be corrected counts the tokens of both requests', async () => {
  const sent = provider([
    { content: '{"ok":1}', usage: { prompt_tokens: 100, completion_tokens: 10 } },
    { content: '{"ok":"yes"}', usage: { prompt_tokens: 140, completion_tokens: 12 } },
  ])
  const { usage } = await askJson('test', [], 'answer', SCHEMA)
  expect(sent()).toBe(2)
  expect(usage).toEqual({ input: 240, output: 22 })
})

test('the cost estimate multiplies each count by its price per million tokens', () => {
  const prices = { model: 'm', input: 0.5, output: 1.5 }
  expect(costOf({ input: 2_000_000, output: 1_000_000 }, prices)).toBe(2.5)
  expect(costOf({ input: 2140, output: 870 }, prices)).toBeCloseTo(0.002375)
})
