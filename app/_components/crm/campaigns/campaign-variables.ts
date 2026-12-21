import type {
  CrmCampaignCustomFieldEntity,
  CrmCampaignCustomFieldOptionDTO,
  CrmCampaignVariableSourceDTO,
  CrmCampaignVariableSourceKind,
  CrmCampaignWhatsAppTemplateOptionDTO,
  CrmCampaignWhatsAppVariablesDTO,
} from '@/types/crm-campaign'
import {
  CUSTOM_FIELD_ENTITY_LABEL,
  VARIABLE_SOURCE_LABEL,
} from './campaign-labels'

export const EMPTY_VARIABLES: CrmCampaignWhatsAppVariablesDTO = {
  header: {},
  body: {},
  buttons: {},
}

export type VariableGroup = keyof CrmCampaignWhatsAppVariablesDTO

export function variableSlots(
  template: CrmCampaignWhatsAppTemplateOptionDTO,
) {
  const slots: { group: VariableGroup; key: string; label: string }[] = []
  for (let i = 1; i <= template.fields.headerVariables; i += 1) {
    slots.push({ group: 'header', key: String(i), label: `Cabeçalho {{${i}}}` })
  }
  for (let i = 1; i <= template.fields.bodyVariables; i += 1) {
    slots.push({ group: 'body', key: String(i), label: `Mensagem {{${i}}}` })
  }
  for (const index of template.fields.urlButtons) {
    const button = template.buttons[index]
    slots.push({
      group: 'buttons',
      key: String(index),
      label: `Botão “${button?.label ?? index + 1}” (fim da URL)`,
    })
  }
  return slots
}

/**
 * Starting mapping of a template: every dynamic URL button takes the
 * campaign link code — the button's base URL points to the click redirect
 * (`…/api/crm/campaigns/c/{{1}}`), so each contact opens their tracked link.
 */
export function defaultTemplateVariables(
  template: CrmCampaignWhatsAppTemplateOptionDTO,
): CrmCampaignWhatsAppVariablesDTO {
  const buttons: Record<string, CrmCampaignVariableSourceDTO> = {}
  for (const index of template.fields.urlButtons) {
    buttons[String(index)] = { source: 'link_code' }
  }
  return { header: {}, body: {}, buttons }
}

const CUSTOM_FIELD_PREFIX = 'custom_field:'

export const BASE_SOURCE_ITEMS = (
  Object.keys(VARIABLE_SOURCE_LABEL) as CrmCampaignVariableSourceKind[]
)
  .filter((value) => value !== 'custom_field')
  .map((value) => ({
    value: value as string,
    label: VARIABLE_SOURCE_LABEL[value],
  }))

export function customFieldItems(fields: CrmCampaignCustomFieldOptionDTO[]) {
  return fields.map((field) => ({
    value: `${CUSTOM_FIELD_PREFIX}${field.entity}:${field.key}`,
    label: `${CUSTOM_FIELD_ENTITY_LABEL[field.entity]} › ${field.label}`,
  }))
}

export function sourceSelectValue(
  current: CrmCampaignVariableSourceDTO | undefined,
) {
  if (!current) return null
  if (current.source !== 'custom_field') return current.source
  return `${CUSTOM_FIELD_PREFIX}${current.entity}:${current.key}`
}

export function sourceFromSelectValue(
  value: string,
): CrmCampaignVariableSourceDTO {
  if (!value.startsWith(CUSTOM_FIELD_PREFIX)) {
    return { source: value as CrmCampaignVariableSourceKind }
  }
  const [entity, ...key] = value.slice(CUSTOM_FIELD_PREFIX.length).split(':')
  return {
    source: 'custom_field',
    entity: entity as CrmCampaignCustomFieldEntity,
    key: key.join(':'),
  }
}


/** True when a mapping points at the campaign link (needs a destination). */
export function variablesUseLink(
  variables: CrmCampaignWhatsAppVariablesDTO | null | undefined,
): boolean {
  if (!variables) return false
  return [variables.header, variables.body, variables.buttons].some((group) =>
    Object.values(group ?? {}).some(
      (item) => item.source === 'link' || item.source === 'link_code',
    ),
  )
}

/** Every slot of the template has a source (a blank one fails the launch). */
export function variablesComplete(
  template: CrmCampaignWhatsAppTemplateOptionDTO,
  variables: CrmCampaignWhatsAppVariablesDTO | null | undefined,
): boolean {
  const current = variables ?? EMPTY_VARIABLES
  return variableSlots(template).every((slot) => {
    const item = current[slot.group]?.[slot.key]
    if (!item) return false
    return item.source !== 'static' || Boolean(item.value?.trim())
  })
}
