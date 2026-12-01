import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { applyTheme, getTheme } from './lib/settings'

// Apply the saved appearance before anything is drawn.
getTheme()
  .then(applyTheme)
  .finally(() => mount(App, { target: document.getElementById('app')! }))

if (import.meta.env.VITE_SELFTEST) {
  import('./selftest').then((m) => m.runSelfTest())
}
