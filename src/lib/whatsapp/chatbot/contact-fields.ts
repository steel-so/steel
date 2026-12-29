import {
  type CustomFieldType,
  formatCustomFieldValue,
} from '@/src/lib/custom-field-value'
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

export interface ContactFieldReference {
  nodeId: string
  variable: string
}

const REFERENCE = /\{\{\s*(campo_[a-z0-9_]*)\s*\}\}/g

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
 * contact with a value for the field wins.
 */
export function contactFieldValues(
  fields: FieldLike[],
  values: { recordId: string; definitionId: string; value: unknown }[],
  recordIds: string[],
): Record<string, string> {
  const result: Record<string, string> = {}
  for (const field of fields.filter(isReadableContactField)) {
    for (const recordId of recordIds) {
      const stored = values.find(
        (row) => row.recordId === recordId && row.definitionId === field.id,
      )
      const text = formatCustomFieldValue(field.type, stored?.value)
      if (!text) continue
      result[contactFieldVariable(field.key)] = text
      break
    }
  }
  return result
}
