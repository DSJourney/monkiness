// The small part of JSON Schema that model answers are checked against. Providers differ in
// how strictly they enforce a schema, so every answer is checked here whatever they promise.

export type Schema =
  | { type: 'string'; enum?: readonly string[]; description?: string }
  | { type: 'integer'; description?: string }
  | { type: 'array'; items: Schema; description?: string }
  | {
      type: 'object'
      properties: Record<string, Schema>
      required: readonly string[]
      additionalProperties: false
      description?: string
    }

/**
 * Everything wrong with `value`, as readable sentences; empty when it fits the schema. A
 * stored record may hold more than the model wrote, so there `extra` fields are no problem.
 */
export function problems(value: unknown, schema: Schema, at = 'answer', extra = false): string[] {
  if (schema.type === 'string') {
    if (typeof value !== 'string') return [`${at} should be text`]
    if (schema.enum && !schema.enum.includes(value))
      return [`${at} should be one of ${schema.enum.join(', ')}, not "${value}"`]
    return []
  }
  if (schema.type === 'integer')
    return Number.isInteger(value) ? [] : [`${at} should be a whole number`]
  if (schema.type === 'array') {
    if (!Array.isArray(value)) return [`${at} should be a list`]
    return value.flatMap((item, index) => problems(item, schema.items, `${at}[${index}]`, extra))
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return [`${at} should be an object`]
  const fields = value as Record<string, unknown>
  return [
    ...schema.required.filter((key) => !(key in fields)).map((key) => `${at}.${key} is missing`),
    ...Object.keys(fields)
      .filter((key) => !extra && !(key in schema.properties))
      .map((key) => `${at}.${key} is not expected`),
    ...Object.entries(schema.properties).flatMap(([key, inner]) =>
      key in fields ? problems(fields[key], inner, `${at}.${key}`, extra) : [],
    ),
  ]
}

/** Whether a stored record has everything the views read, whatever else is in it. */
export const holds = (value: unknown, schema: Schema) =>
  problems(value, schema, 'record', true).length === 0
