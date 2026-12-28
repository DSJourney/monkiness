// One confirmation before anything goes to a hosted model. A view calls `confirmSend` and
// waits; SendDialog.svelte, mounted once, shows exactly what would leave and settles it.

import type { LlmStatus, Message } from './llm'

type Request = { host: string; messages: Message[]; settle: (confirmed: boolean) => void }

export const sending = $state<{ request: Request | null }>({ request: null })

/**
 * Resolves to the user's answer. No question for a model on this computer: what its server may
 * pass on is said once, in the native dialog that approves it.
 */
export function confirmSend(model: LlmStatus, messages: Message[]): Promise<boolean> {
  if (model.local) return Promise.resolve(true)
  return new Promise((resolve) => {
    sending.request = {
      host: model.host,
      messages,
      settle: (confirmed) => {
        sending.request = null
        resolve(confirmed)
      },
    }
  })
}
