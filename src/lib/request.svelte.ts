// A request to the language model as a view shows it: the seconds it has taken, a way to
// cancel it, and what becomes of it when the user goes to another view meanwhile.

import { onDestroy } from 'svelte'

let waits = $state(0)

/**
 * Whether an answer is still being waited for that will be saved when it comes in. All data
 * must not be replaced meanwhile: an older copy holds the same applications, and nothing
 * would show that the answer was about the data that is gone.
 */
export const isWaiting = () => waits > 0

/** Does work that counts as waiting, from the first request to the last thing saved. */
export async function whileWaiting<Result>(work: () => Promise<Result>): Promise<Result> {
  waits += 1
  try {
    return await work()
  } finally {
    waits -= 1
  }
}

/** To be called while a view is set up. */
export function modelRequest() {
  let current = $state<AbortController | null>(null)
  let seconds = $state(0)
  let left = false
  let abandon = () => {}
  onDestroy(() => {
    left = true
    abandon()
  })

  return {
    get running() {
      return current !== null
    },
    get seconds() {
      return seconds
    },
    cancel: () => current?.abort(),
    /**
     * Runs the request. Leaving the view cancels it, because there is nothing left to show
     * the answer in, unless `outlivesView`: then the work saves its own result, which must
     * hold up wherever the user is by then.
     */
    async run<Result>(
      work: (signal: AbortSignal) => Promise<Result>,
      { outlivesView = false } = {},
    ): Promise<Result> {
      const own = new AbortController()
      if (left && !outlivesView) own.abort()
      abandon = () => {
        if (!outlivesView) own.abort()
      }
      current = own
      seconds = 0
      const clock = setInterval(() => (seconds += 1), 1000)
      try {
        const result = await whileWaiting(() => work(own.signal))
        // Cancelled as the answer came in: it is still not wanted.
        if (own.signal.aborted) throw new Error('Cancelled.')
        return result
      } finally {
        clearInterval(clock)
        current = null
      }
    },
  }
}
