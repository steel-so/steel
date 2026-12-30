import {
  type CustomFieldType,
  formatCustomFieldValue,
} from '@/src/lib/custom-field-value'
import { interpolate } from '@/src/lib/whatsapp/chatbot/text'
import type { ChatbotFlow } from '@/src/schemas/whatsapp-chatbot.schema'

/**
 * Contact fields a flow can read as `{{campo_<key>}}`. They are looked up
 * while the flow runs and never saved with the session, whose variables every
 * module member can read.
 */
export const CONTACT_FIELD_PREFIX = 'campo_'

interface FieldLike {
  id: string
  key: string
  type: CustomFieldType
}

/** CPF and CNPJ stay out: a CPF is only ever compared, by its own block. */
export function isReadableContactField(field: Pick<FieldLike, 'type'>) {
  return field.type !== 'CPF' && field.type !== 'CNPJ'
}

export function contactFieldVariable(key: string): string {
  return `${CONTACT_FIELD_PREFIX}${key}`
}

/** How many items a text field lists, as `campo_<key>_qtd`. */
export function contactFieldCountVariable(key: string): string {
  return `${contactFieldVariable(key)}_qtd`
}

/** Every variable a field offers; only text fields can hold a list. */
export function contactFieldVariables(
  field: Pick<FieldLike, 'key' | 'type'>,
): string[] {
  if (!isReadableContactField(field)) return []
  return field.type === 'TEXT'
    ? [contactFieldVariable(field.key), contactFieldCountVariable(field.key)]
    : [contactFieldVariable(field.key)]
}

/** Items of a `1234;4321` cell. A link may carry `;`, so it is never split. */
function listItems(text: string): string[] {
  if (text.includes('://')) return [text]
  return text
    .split(';')
    .map((item) => item.trim())
    .filter(Boolean)
}

/** `1234, 4321`, or `350,00; 360,00` when the items have commas themselves. */
function joinItems(items: string[]): string {
  return items.join(items.some((item) => item.includes(',')) ? '; ' : ', ')
}

export interface ContactFieldReference {
  nodeId: string
  variable: string
}

const REFERENCE = /\{\{\s*(campo_[a-z0-9_]*)\s*\}\}/g

/**
 * Text sent to the contact. A line whose contact fields are all empty is left
 * out, so a contact with partial data gets what there is instead of a label
 * followed by nothing.
 */
export function interpolateMessage(
  template: string,
  values: Record<string, string>,
): string {
  const lines = template.split('\n')
  const kept = lines.filter((line) => {
    const names = [...line.matchAll(REFERENCE)].map((match) => match[1])
    return names.length === 0 || names.some((name) => values[name]?.trim())
  })
  const text = interpolate(kept.join('\n'), values)
  return kept.length < lines.length ? text.replace(/\n{3,}/g, '\n\n') : text
}

/** Every `campo_*` name the flow reads, in texts and in conditions. */
export function contactFieldReferences(
  flow: ChatbotFlow,
): ContactFieldReference[] {
  return flow.nodes.flatMap((node) => {
    const names = new Set(
      [...JSON.stringify(node.data).matchAll(REFERENCE)].map(
        (match) => match[1],
      ),
    )
    if (node.type === 'condition') {
      for (const branch of node.data.branches) {
        if (branch.variable.startsWith(CONTACT_FIELD_PREFIX)) {
          names.add(branch.variable)
        }
      }
    }
    return [...names].map((variable) => ({ nodeId: node.id, variable }))
  })
}

/**
 * Values by variable name. `recordIds` is in order of preference: the first
 * contact with a value for the field wins. A field named like the count of
 * another one keeps its own value.
 */
export function contactFieldValues(
  fields: FieldLike[],
  values: { recordId: string; definitionId: string; value: unknown }[],
  recordIds: string[],
): Record<string, string> {
  const result: Record<string, string> = {}
  const counts: Record<string, string> = {}
  for (const field of fields.filter(isReadableContactField)) {
    for (const recordId of recordIds) {
      const stored = values.find(
        (row) => row.recordId === recordId && row.definitionId === field.id,
      )
      const text = formatCustomFieldValue(field.type, stored?.value)
      const items = field.type === 'TEXT' ? listItems(text) : [text]
      if (!text || items.length === 0) continue
      result[contactFieldVariable(field.key)] = joinItems(items)
      if (field.type === 'TEXT') {
        counts[contactFieldCountVariable(field.key)] = String(items.length)
      }
      break
    }
  }
  return { ...counts, ...result }
}
