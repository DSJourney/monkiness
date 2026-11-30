import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'

mount(App, { target: document.getElementById('app')! })

if (import.meta.env.VITE_SELFTEST) {
  import('./selftest').then((m) => m.runSelfTest())
}
