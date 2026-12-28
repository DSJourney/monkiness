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

const MODEL = { base_url: 'https://api.example.com/v1', model: 'm' }

/** Stands in for the app shell: answers each request with the next reply in turn. */
function provider(replies: { content: string; usage?: object }[]) {
  let sent = 0
  mockIPC((command, payload) => {
    if (command !== 'llm_request') return null
    // Every request says which model the user was shown, for the app shell to hold it to.
    expect((payload as { approved: unknown }).approved).toEqual(MODEL)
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
  expect(await askJson(MODEL, 'test', [], 'answer', SCHEMA)).toEqual({
    answer: { ok: 'yes' },
    usage: { input: 100, output: 10 },
  })
})

test('an answer that had to be corrected counts the tokens of both requests', async () => {
  const sent = provider([
    { content: '{"ok":1}', usage: { prompt_tokens: 100, completion_tokens: 10 } },
    { content: '{"ok":"yes"}', usage: { prompt_tokens: 140, completion_tokens: 12 } },
  ])
  const { usage } = await askJson(MODEL, 'test', [], 'answer', SCHEMA)
  expect(sent()).toBe(2)
  expect(usage).toEqual({ input: 240, output: 22 })
})

test('the cost estimate multiplies each count by its price per million tokens', () => {
  const prices = { model: 'm', input: 0.5, output: 1.5 }
  expect(costOf({ input: 2_000_000, output: 1_000_000 }, prices)).toBe(2.5)
  expect(costOf({ input: 2140, output: 870 }, prices)).toBeCloseTo(0.002375)
})

test('nothing is sent once a request has been cancelled, not even a correction', async () => {
  const controller = new AbortController()
  let sent = 0
  mockIPC((command) => {
    if (command !== 'llm_request') return null
    sent++
    controller.abort() // while the answer is on its way
    return { choices: [{ message: { content: 'not JSON' } }] }
  })
  await expect(askJson(MODEL, 'test', [], 'answer', SCHEMA, controller.signal)).rejects.toThrow(
    'Cancelled.',
  )
  await expect(askJson(MODEL, 'test', [], 'answer', SCHEMA, controller.signal)).rejects.toThrow()
  expect(sent).toBe(1)
})

/** Collects the conversations sent; `answer` gives each one's reply or throws its error. */
function recorded(answer: (sent: number) => string) {
  const conversations: { role: string; content: string }[][] = []
  mockIPC((command, payload) => {
    if (command !== 'llm_request') return null
    const { approved, body } = payload as { approved: unknown; body: { messages: never[] } }
    expect(approved).toEqual(MODEL)
    conversations.push(body.messages)
    return { choices: [{ message: { content: answer(conversations.length) } }] }
  })
  return conversations
}

test('a correction adds the answer and what was wrong with it, and nothing else', async () => {
  const conversations = recorded((sent) => (sent === 1 ? '{"ok":1}' : '{"ok":"yes"}'))
  const asked = [{ role: 'user' as const, content: 'What the user was shown' }]
  await askJson(MODEL, 'test', asked, 'answer', SCHEMA)
  const [first, second] = conversations
  expect(first).toEqual(asked)
  expect(second.slice(0, 2)).toEqual([...asked, { role: 'assistant', content: '{"ok":1}' }])
  expect(second).toHaveLength(3)
  expect(second[2].content).toContain('answer.ok should be text')
})

test('only the status decides whether another format is tried, not what the provider wrote', async () => {
  const refusing = (status: string) =>
    recorded((sent) => {
      if (sent === 1) throw new Error(`Refused. (The service answered ${status})`)
      return '{"ok":"yes"}'
    })
  const refused = refusing('400 Bad Request. No schemas')
  await askJson(MODEL, 'test', [], 'answer', SCHEMA)
  expect(refused).toHaveLength(2)
  const failed = refusing('500 Error. It (The service answered 400 before) failed')
  await expect(askJson(MODEL, 'test', [], 'answer', SCHEMA)).rejects.toThrow('500')
  expect(failed).toHaveLength(1)
})
