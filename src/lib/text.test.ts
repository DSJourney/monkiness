import { expect, test } from 'vitest'
import { t } from './text'

test('returns plain text unchanged', () => {
  expect(t('data.heading')).toBe('Your data')
})

test('fills placeholders with the given values', () => {
  expect(t('data.exported', { path: '/tmp/a.db' })).toBe('Exported to /tmp/a.db')
})

test('leaves a placeholder visible when its value is missing', () => {
  expect(t('data.exported')).toBe('Exported to {path}')
})
