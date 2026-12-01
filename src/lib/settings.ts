// Interface preferences, kept in the settings table so they travel with an export.

import { getCurrentWindow } from '@tauri-apps/api/window'
import { execute, query } from './db'

export async function getSetting(key: string): Promise<string | null> {
  const rows = await query<{ value: string }>('SELECT value FROM settings WHERE key = ?1', [key])
  return rows[0]?.value ?? null
}

export const setSetting = (key: string, value: string) =>
  execute('INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)', [key, value])

export const THEMES = ['system', 'light', 'dark'] as const
export type Theme = (typeof THEMES)[number]

export async function getTheme(): Promise<Theme> {
  const saved = await getSetting('theme')
  return THEMES.find((theme) => theme === saved) ?? 'system'
}

/** Switches the whole window, title bar included; the stylesheet follows the window. */
export const applyTheme = (theme: Theme) =>
  getCurrentWindow().setTheme(theme === 'system' ? null : theme)

export async function setTheme(theme: Theme) {
  await setSetting('theme', theme)
  await applyTheme(theme)
}

/** Terms the user has asked CV matches to leave out, as normalised keys (see terms.ts). */
export async function getIgnoredTerms(): Promise<Set<string>> {
  return new Set(JSON.parse((await getSetting('ignored_terms')) ?? '[]') as string[])
}

export const setIgnoredTerms = (terms: ReadonlySet<string>) =>
  setSetting('ignored_terms', JSON.stringify([...terms].sort()))
