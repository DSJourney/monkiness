import { expect, test } from 'vitest'
import { problems, type Schema } from './schema'

const schema: Schema = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'items'],
  properties: {
    summary: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['status'],
        properties: { status: { type: 'string', enum: ['met', 'missing'] } },
      },
    },
  },
}

test('accepts an answer that fits', () => {
  expect(problems({ summary: 'ok', items: [{ status: 'met' }] }, schema)).toEqual([])
})

test('names what is missing, unexpected or of the wrong kind, and where', () => {
  expect(problems({ items: [{ status: 'maybe' }, 3], extra: 1 }, schema)).toEqual([
    'answer.summary is missing',
    'answer.extra is not expected',
    'answer.items[0].status should be one of met, missing, not "maybe"',
    'answer.items[1] should be an object',
  ])
})

test('rejects answers that are not objects at all', () => {
  expect(problems('text', schema)).toEqual(['answer should be an object'])
  expect(problems(null, schema)).toEqual(['answer should be an object'])
  expect(problems({ summary: 1, items: 'x' }, schema)).toEqual([
    'answer.summary should be text',
    'answer.items should be a list',
  ])
})
