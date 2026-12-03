// Interface preferences, kept in the settings table so they travel with an export.

import { getCurrentWindow } from '@tauri-apps/api/window'
import { execute, query } from './db'
import type { Prices } from './llm'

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

/** Applications the user has left out of the skills comparison, by id. */
export async function getSkillsExcluded(): Promise<Set<number>> {
  return new Set(JSON.parse((await getSetting('skills_excluded')) ?? '[]') as number[])
}

export const setSkillsExcluded = (applicationIds: number[]) =>
  setSetting('skills_excluded', JSON.stringify(applicationIds))

/** The résumé the skills comparison was last made against, by id. */
export async function getSkillsCv(): Promise<number | null> {
  return JSON.parse((await getSetting('skills_cv')) ?? 'null') as number | null
}

export const setSkillsCv = (cvId: number) => setSetting('skills_cv', JSON.stringify(cvId))

/** The prices entered for this model; null until both are filled in, or for any other model. */
export async function getPrices(model: string): Promise<Prices | null> {
  const prices = JSON.parse((await getSetting('llm_prices')) ?? 'null') as Prices | null
  return prices?.model === model && prices.input > 0 && prices.output > 0 ? prices : null
}

export const setPrices = (prices: Prices) => setSetting('llm_prices', JSON.stringify(prices))
