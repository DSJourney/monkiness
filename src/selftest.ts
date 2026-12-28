// Network lock-down self-test. Compiled in only when VITE_SELFTEST is set at build time:
//
//   VITE_SELFTEST=1 npm run tauri build -- --debug
//
// It tries every route a script in this window could use to reach the internet and records
// what happened in the settings table under the key "selftest". All five probes must be
// "blocked"; the fact that the result could be saved proves the app's own channel still works.

import { invoke } from '@tauri-apps/api/core'

const TARGET = 'example.com'

// "failed" is a request that did not get through but that no rule was seen to stop, as when
// the computer is offline. It proves nothing about the lock-down.
type Outcome = 'blocked' | 'failed' | 'ALLOWED' | 'timeout'

const pause = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds))

const save = (result: object) =>
  invoke('db_execute', {
    sql: 'INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)',
    params: ['selftest', JSON.stringify(result)],
  })

export async function runSelfTest() {
  const violations: { directive: string; uri: string }[] = []
  document.addEventListener('securitypolicyviolation', (e) =>
    violations.push({ directive: e.effectiveDirective, uri: e.blockedURI }),
  )

  /** Tries one route; "blocked" only if the policy reported stopping this very address. */
  async function probe(directive: string, scheme: string, attempt: () => Promise<unknown>) {
    const late = pause(5000).then((): Outcome => 'timeout')
    const tried = attempt().then(
      (): Outcome => 'ALLOWED',
      (): Outcome => 'failed',
    )
    const outcome = await Promise.race([tried, late])
    await pause(100) // the report may come after the failure
    const stopped = violations.some(
      (seen) => seen.directive === directive && seen.uri.startsWith(scheme),
    )
    return outcome === 'failed' && stopped ? 'blocked' : outcome
  }

  const result: Record<string, unknown> = {
    fetch: await probe('connect-src', 'https:', () =>
      fetch(`https://${TARGET}/`, { mode: 'no-cors' }),
    ),
    image: await probe(
      'img-src',
      'https:',
      () =>
        new Promise((resolve, reject) => {
          const img = new Image()
          img.onload = resolve
          img.onerror = reject
          img.src = `https://${TARGET}/favicon.ico?${Date.now()}`
        }),
    ),
    websocket: await probe(
      'connect-src',
      'wss:',
      () =>
        new Promise((resolve, reject) => {
          const socket = new WebSocket(`wss://${TARGET}/`)
          socket.onopen = resolve
          socket.onerror = reject
        }),
    ),
    eval: await probe('script-src', 'eval', async () => new Function('return 1')()),
  }

  // Last, because if it works this page is gone: saved as allowed first, and put right only
  // if the page is still here to do so.
  await save({ ...result, navigation: 'ALLOWED', violations })
  window.location.href = `https://${TARGET}/`
  await pause(3000)
  await save({ ...result, navigation: 'blocked', violations })
}
