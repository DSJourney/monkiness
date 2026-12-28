// Asking the approved language model for a structured answer. Requests go through the
// outbound gate in the app shell (see src-tauri/src/egress.rs), which adds the address,
// the model name and the key; this side only writes the conversation and checks the reply.

import { invoke } from '@tauri-apps/api/core'
import { problems, type Schema } from './schema'

export type LlmStatus = {
  base_url: string
  model: string
  host: string
  /** Served from this computer, so the app itself sends nothing out. */
  local: boolean
  key_saved: boolean
}

export type Message = { role: 'system' | 'user' | 'assistant'; content: string }

/** Tokens, the units a provider bills by: those it read and those it wrote. */
export type Usage = { input: number; output: number }

/** What a provider charges per million tokens, as the user entered it for one model. */
export type Prices = { model: string; input: number; output: number }

/** What some usage cost at those prices. An estimate: the provider's invoice is what counts. */
export const costOf = (usage: Usage, prices: Prices) =>
  (usage.input * prices.input + usage.output * prices.output) / 1_000_000

export const llmStatus = () => invoke<LlmStatus | null>('llm_status')

/** Asks the user, in a native dialog, to approve this model. Resolves to their answer. */
export const configureLlm = (baseUrl: string, model: string, key: string | null) =>
  invoke<boolean>('llm_configure', { baseUrl, model, key })

export const forgetLlm = () => invoke<void>('llm_forget')

/** The reply text of a chat completion; some providers send it as a list of chunks. */
export function replyText(response: unknown): string {
  const content = (response as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0]
    ?.message?.content
  if (typeof content === 'string') return content
  if (Array.isArray(content))
    return content.map((chunk) => (typeof chunk?.text === 'string' ? chunk.text : '')).join('')
  throw new Error('The model sent no answer.')
}

/** The token counts a provider reports with an answer; zero when it reports none. */
export function usageOf(response: unknown): Usage {
  const usage = (response as { usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } })
    ?.usage
  return {
    input: Number(usage?.prompt_tokens) || 0,
    output: Number(usage?.completion_tokens) || 0,
  }
}

/** Parses a reply as JSON, tolerating a Markdown code fence around it. */
export function parseReply(text: string): unknown {
  const body = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  try {
    return JSON.parse(body)
  } catch {
    throw new Error('The model did not answer with valid JSON.')
  }
}

/**
 * Sends a conversation to `model` and returns its answer, checked against `schema`.
 * A reply that does not fit is sent back once with what is wrong; a second miss is an error.
 * Every request this takes goes to the model the user was shown: the app shell refuses if
 * another has been set up since. `usage` adds them all up.
 */
export async function askJson<Answer>(
  model: Pick<LlmStatus, 'base_url' | 'model'>,
  purpose: string,
  messages: Message[],
  name: string,
  schema: Schema,
  signal?: AbortSignal,
): Promise<{ answer: Answer; usage: Usage }> {
  const usage: Usage = { input: 0, output: 0 }
  const approved = { base_url: model.base_url, model: model.model }
  const send = async (conversation: Message[], format: object): Promise<string> => {
    if (signal?.aborted) throw new Error('Cancelled.')
    const id = crypto.randomUUID()
    const cancel = () => void invoke('llm_cancel', { id })
    signal?.addEventListener('abort', cancel)
    try {
      const body = { messages: conversation, response_format: format, temperature: 0.2 }
      const response = await invoke('llm_request', { id, purpose, approved, body })
      const used = usageOf(response)
      usage.input += used.input
      usage.output += used.output
      return replyText(response)
    } finally {
      signal?.removeEventListener('abort', cancel)
    }
  }

  const strict = { type: 'json_schema', json_schema: { name, schema, strict: true } }
  let format: object = strict
  let reply: string
  try {
    reply = await send(messages, format)
  } catch (error) {
    // Some servers only offer plain JSON mode; the schema is in the prompt and checked below.
    // The status is the app shell's own wording; what the provider said comes after it.
    if (!/^[^(]*\(The service answered (400|422) /.test(String(error))) throw error
    format = { type: 'json_object' }
    reply = await send(messages, format)
  }

  for (let attempt = 0; ; attempt++) {
    let wrong: string[]
    try {
      const answer = parseReply(reply)
      wrong = problems(answer, schema)
      if (!wrong.length) return { answer: answer as Answer, usage }
    } catch (error) {
      wrong = [(error as Error).message]
    }
    if (attempt === 1)
      throw new Error(`The model's answer was not in the expected form: ${wrong.slice(0, 3).join('; ')}`)
    reply = await send(
      [
        ...messages,
        { role: 'assistant', content: reply },
        {
          role: 'user',
          content: `That answer does not have the required form: ${wrong.slice(0, 10).join('; ')}. Answer again with only the corrected JSON object.`,
        },
      ],
      format,
    )
  }
}
