import type { CrmCustomFieldDefinition } from '@prisma/client'
import { validationError } from '@/src/errors'
import {
  coerceCustomFieldValue,
  customFieldKeyFromLabel,
} from '@/src/lib/custom-field-value'
import { err, ok, type Result } from '@/src/lib/result'
import { normalizeCsvHeader } from '@/src/lib/servicedesk/csv'
import {
  CrmCustomFieldDefinitionRepository,
  CrmCustomFieldValueRepository,
} from '@/src/repositories/crm-custom-field.repository'
import { AI_CAMPAIGN_NEW_CONTACT_FIELD } from '@/src/schemas/whatsapp-ai-campaign.schema'
import { WHATSAPP_CONTACT_FIELD_LIMIT } from '@/src/schemas/whatsapp-contact-field.schema'

export type ContactFieldColumn = {
  column: string
  field: CrmCustomFieldDefinition
}

/** Contact field named after a sheet column: text, or CPF/CNPJ by name. */
export function createContactFieldFromHeader(
  actorId: string,
  workspaceId: string,
  header: string,
): Promise<Result<CrmCustomFieldDefinition>> {
  const normalized = normalizeCsvHeader(header)
  return CrmCustomFieldDefinitionRepository.create({
    workspaceId,
    createdById: actorId,
    entity: 'WHATSAPP_CONTACT',
    key: customFieldKeyFromLabel(header),
    label: header.slice(0, 80),
    type:
      normalized === 'cpf' ? 'CPF' : normalized === 'cnpj' ? 'CNPJ' : 'TEXT',
  })
}

/** Turns "column → field id or new field" into the fields to fill. */
export async function resolveContactFieldColumns(
  actorId: string,
  workspaceId: string,
  targets: Record<string, string>,
): Promise<Result<ContactFieldColumn[]>> {
  if (Object.keys(targets).length === 0) return ok([])
  const definitions = await CrmCustomFieldDefinitionRepository.listByWorkspace(
    workspaceId,
    { entity: 'WHATSAPP_CONTACT' },
  )
  if (!definitions.ok) return definitions
  const known = [...definitions.value]

  const chosen = Object.entries(targets).filter(
    ([, target]) => target !== AI_CAMPAIGN_NEW_CONTACT_FIELD,
  )
  if (chosen.some(([, target]) => !known.some((f) => f.id === target))) {
    return err(
      validationError('Um dos campos de contato escolhidos não existe mais'),
    )
  }

  const resolved: ContactFieldColumn[] = []
  for (const [column, target] of Object.entries(targets)) {
    const header = normalizeCsvHeader(column)
    let field = known.find((candidate) =>
      target === AI_CAMPAIGN_NEW_CONTACT_FIELD
        ? normalizeCsvHeader(candidate.label) === header
        : candidate.id === target,
    )
    if (!field) {
      if (known.length >= WHATSAPP_CONTACT_FIELD_LIMIT) {
        return err(
          validationError(
            `O workspace já tem ${WHATSAPP_CONTACT_FIELD_LIMIT} campos de contato. Escolha um campo existente para "${column}"`,
          ),
        )
      }
      const created = await createContactFieldFromHeader(
        actorId,
        workspaceId,
        column,
      )
      if (!created.ok) return created
      field = created.value
      known.push(field)
    }
    resolved.push({ column, field })
  }
  return ok(resolved)
}

/**
 * Saves the sheet values on the contacts. Blank cells never erase stored data
 * and a value the field refuses (e.g. a wrong CPF) is only counted.
 */
export async function saveContactFieldColumns(
  columns: ContactFieldColumn[],
  rows: { contactId: string; values: Record<string, string> }[],
): Promise<Result<{ invalid: number }>> {
  if (columns.length === 0) return ok({ invalid: 0 })
  let invalid = 0
  const writes = new Map<
    string,
    { definitionId: string; recordId: string; value: string | number | boolean }
  >()
  for (const row of rows) {
    for (const { column, field } of columns) {
      const coerced = coerceCustomFieldValue(
        { ...field, required: false },
        row.values[column],
      )
      if (!coerced.ok) {
        invalid += 1
        continue
      }
      if (coerced.value === null) continue
      writes.set(`${field.id}:${row.contactId}`, {
        definitionId: field.id,
        recordId: row.contactId,
        value: coerced.value,
      })
    }
  }
  const saved = await CrmCustomFieldValueRepository.replaceMany([
    ...writes.values(),
  ])
  if (!saved.ok) return saved
  return ok({ invalid })
}
