import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [svelte()],
  // Tauri expects a fixed port and its own terminal output left intact.
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  // Tests mount views, which needs Svelte's browser build and not the one for servers.
  resolve: process.env.VITEST ? { conditions: ['browser'] } : undefined,
  test: { include: ['src/**/*.test.ts'] },
})
