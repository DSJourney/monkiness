// Every piece of interface text lives here, so another language is one more dictionary.

const en = {
  'app.name': 'Monkiness',
  'data.heading': 'Your data',
  'data.location': 'Everything is stored in one file on this computer:',
  'data.export': 'Export…',
  'data.import': 'Import…',
  'data.exported': 'Exported to {path}',
  'data.imported': 'Import complete. The previous data was backed up to {backup}',
} as const

export type TextKey = keyof typeof en

export function t(key: TextKey, values: Record<string, string | number> = {}): string {
  return en[key].replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    name in values ? String(values[name]) : placeholder,
  )
}
