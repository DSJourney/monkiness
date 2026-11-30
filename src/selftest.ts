// Network lock-down self-test. Compiled in only when VITE_SELFTEST is set at build time:
//
//   VITE_SELFTEST=1 npm run tauri build -- --debug
//
// It tries every route a script in this window could use to reach the internet and records
// what happened in the settings table under the key "selftest". All four probes must be
// "blocked"; the fact that the result could be saved proves the app's own channel still works.

import { invoke } from '@tauri-apps/api/core'

const TARGET = 'example.com'

type Outcome = 'blocked' | 'ALLOWED' | 'timeout'

const settled = (attempt: (done: (o: Outcome) => void) => void) =>
  new Promise<Outcome>((resolve) => {
    setTimeout(() => resolve('timeout'), 5000)
    attempt(resolve)
  })

export async function runSelfTest() {
  const violations = new Set<string>()
  document.addEventListener('securitypolicyviolation', (e) =>
    violations.add(e.effectiveDirective),
  )

  const result = {
    fetch: await settled((done) => {
      fetch(`https://${TARGET}/`, { mode: 'no-cors' }).then(
        () => done('ALLOWED'),
        () => done('blocked'),
      )
    }),
    image: await settled((done) => {
      const img = new Image()
      img.onload = () => done('ALLOWED')
      img.onerror = () => done('blocked')
      img.src = `https://${TARGET}/favicon.ico?${Date.now()}`
    }),
    websocket: await settled((done) => {
      try {
        const ws = new WebSocket(`wss://${TARGET}/`)
        ws.onopen = () => done('ALLOWED')
        ws.onerror = () => done('blocked')
      } catch {
        done('blocked')
      }
    }),
    eval: await settled((done) => {
      try {
        new Function('return 1')()
        done('ALLOWED')
      } catch {
        done('blocked')
      }
    }),
    policy_violations: [...violations].sort(),
  }

  await invoke('db_execute', {
    sql: 'INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)',
    params: ['selftest', JSON.stringify(result)],
  })
}
