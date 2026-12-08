import z from 'zod'
import {
  CRM_LEAD_AUTOMATION_EVENTS,
  CRM_LEAD_OPEN_STAGE_VALUES,
  CRM_LEAD_STAGES,
  type CrmLeadStageValue,
} from '@/src/lib/crm-funnel'

/**
 * Etapas abertas do painel de leads — destinos válidos para reabrir um lead
 * perdido (WON e LOST ficam de fora: reabrir é justamente sair dela).
 */
export const CRM_LEAD_OPEN_STAGES = CRM_LEAD_OPEN_STAGE_VALUES

export const CrmLeadOpenStageEnum = z.enum(CRM_LEAD_OPEN_STAGES)

export type CrmLeadOpenStage = z.infer<typeof CrmLeadOpenStageEnum>

export const CRM_FUNNEL_MAX_PER_LEAD_PER_DAY_MIN = 1
export const CRM_FUNNEL_MAX_PER_LEAD_PER_DAY_MAX = 100

export const CrmFunnelAutomationEventEnum = z.enum(CRM_LEAD_AUTOMATION_EVENTS)

export const CRM_PROPOSAL_VALIDITY_DAYS_MIN = 1
export const CRM_PROPOSAL_VALIDITY_DAYS_MAX = 365

/**
 * Valores iniciais das configurações do CRM. Uma workspace sem linha em
 * `crm_settings` usa exatamente estes valores (espelhados nos `@default` do
 * model `CrmSettings`).
 */
export const CRM_SETTINGS_DEFAULTS = {
  leadReopenStage: 'RECEIVED',
  proposalValidityDays: 15,
  notifyProposalExpiry: true,
  funnelAutomationEnabled: true,
  funnelAutomationMaxStage: 'NEGOTIATION',
  funnelAutomationDisabledEvents: [],
  funnelAutomationMaxPerLeadPerDay: 5,
  funnelNotifyOwner: true,
} as const satisfies {
  leadReopenStage: CrmLeadOpenStage
  proposalValidityDays: number
  notifyProposalExpiry: boolean
  funnelAutomationEnabled: boolean
  funnelAutomationMaxStage: CrmLeadStageValue
  funnelAutomationDisabledEvents: readonly string[]
  funnelAutomationMaxPerLeadPerDay: number
  funnelNotifyOwner: boolean
}

export const UpdateCrmSettingsSchema = z
  .object({
    leadReopenStage: CrmLeadOpenStageEnum.optional(),
    proposalValidityDays: z
      .number()
      .int('Informe um número inteiro de dias')
      .min(
        CRM_PROPOSAL_VALIDITY_DAYS_MIN,
        `A validade mínima é de ${CRM_PROPOSAL_VALIDITY_DAYS_MIN} dia`,
      )
      .max(
        CRM_PROPOSAL_VALIDITY_DAYS_MAX,
        `A validade máxima é de ${CRM_PROPOSAL_VALIDITY_DAYS_MAX} dias`,
      )
      .optional(),
    notifyProposalExpiry: z.boolean().optional(),
    funnelAutomationEnabled: z.boolean().optional(),
    funnelAutomationMaxStage: z.enum(CRM_LEAD_STAGES).optional(),
    funnelAutomationDisabledEvents: z
      .array(CrmFunnelAutomationEventEnum)
      .max(CRM_LEAD_AUTOMATION_EVENTS.length)
      .optional(),
    funnelAutomationMaxPerLeadPerDay: z
      .number()
      .int('Informe um número inteiro')
      .min(
        CRM_FUNNEL_MAX_PER_LEAD_PER_DAY_MIN,
        `O mínimo é ${CRM_FUNNEL_MAX_PER_LEAD_PER_DAY_MIN} por dia`,
      )
      .max(
        CRM_FUNNEL_MAX_PER_LEAD_PER_DAY_MAX,
        `O máximo é ${CRM_FUNNEL_MAX_PER_LEAD_PER_DAY_MAX} por dia`,
      )
      .optional(),
    funnelNotifyOwner: z.boolean().optional(),
  })
  .refine((dto) => Object.values(dto).some((value) => value !== undefined), {
    message: 'Informe ao menos uma configuração',
  })

export type UpdateCrmSettingsDTO = z.infer<typeof UpdateCrmSettingsSchema>
