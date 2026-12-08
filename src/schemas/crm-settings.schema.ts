import z from 'zod'
import {
  CRM_LEAD_AUTOMATION_EVENTS,
  CRM_LEAD_OPEN_STAGE_VALUES,
  CRM_LEAD_STAGES,
  type CrmLeadStageValue,
} from '@/src/lib/crm-funnel'
import { GoalAlertThresholdsSchema } from './crm-goal.schema'

/**
 * Etapas abertas do painel de leads — destinos válidos para reabrir um lead
 * perdido (WON e LOST ficam de fora: reabrir é justamente sair dela).
 */
export const CRM_LEAD_OPEN_STAGES = CRM_LEAD_OPEN_STAGE_VALUES

export const CrmLeadOpenStageEnum = z.enum(CRM_LEAD_OPEN_STAGES)

export type CrmLeadOpenStage = z.infer<typeof CrmLeadOpenStageEnum>

/**
 * Regras de atribuição automática do responsável de uma oportunidade nova:
 * carteira (dono da conta), produto e rodízio.
 */
export const CRM_OWNER_STRATEGIES = [
  'PORTFOLIO',
  'PRODUCT',
  'ROUND_ROBIN',
] as const

export const CrmOwnerStrategyEnum = z.enum(CRM_OWNER_STRATEGIES)

export type CrmOwnerStrategy = z.infer<typeof CrmOwnerStrategyEnum>

export const CRM_OWNER_POOL_MAX = 100
export const CRM_FUNNEL_MAX_PER_LEAD_PER_DAY_MIN = 1
export const CRM_FUNNEL_MAX_PER_LEAD_PER_DAY_MAX = 100

export const CrmFunnelAutomationEventEnum = z.enum(CRM_LEAD_AUTOMATION_EVENTS)

export const CRM_REPORTS_MEMBER_VISIBILITIES = ['ALL', 'OWN'] as const

export const CrmReportsMemberVisibilityEnum = z.enum(
  CRM_REPORTS_MEMBER_VISIBILITIES,
)

export type CrmReportsMemberVisibility = z.infer<
  typeof CrmReportsMemberVisibilityEnum
>

export const CRM_PROPOSAL_VALIDITY_DAYS_MIN = 1
export const CRM_PROPOSAL_VALIDITY_DAYS_MAX = 365
export const CRM_CUSTOMER_INACTIVE_DAYS_MIN = 7
export const CRM_CUSTOMER_INACTIVE_DAYS_MAX = 730
export const CRM_RENEWAL_LEAD_DAYS_MIN = 7
export const CRM_RENEWAL_LEAD_DAYS_MAX = 365
export const CRM_WORKFLOW_RUN_RETENTION_DAYS_MIN = 7
export const CRM_WORKFLOW_RUN_RETENTION_DAYS_MAX = 730

/**
 * Valores iniciais das configurações do CRM (a atribuição de responsável
 * começa vazia: só manual). Uma workspace sem linha em
 * `crm_settings` usa exatamente estes valores (espelhados nos `@default` do
 * model `CrmSettings`).
 */
export const CRM_SETTINGS_DEFAULTS = {
  leadReopenStage: 'RECEIVED',
  proposalValidityDays: 15,
  notifyProposalExpiry: true,
  customerInactiveAfterDays: 90,
  funnelAutomationEnabled: true,
  funnelAutomationMaxStage: 'NEGOTIATION',
  funnelAutomationDisabledEvents: [],
  funnelAutomationMaxPerLeadPerDay: 5,
  funnelNotifyOwner: true,
  goalNotificationsEnabled: true,
  goalAlertThresholds: [50, 80, 100] as number[],
  goalNotifyManagers: false,
  customerWinbackEnabled: false,
  customerWinbackCampaignId: null,
  renewalLeadDays: 60,
  renewalAutoCreateOpportunity: true,
  workflowRunRetentionDays: 90,
  reportsMemberVisibility: 'OWN',
} as const satisfies {
  leadReopenStage: CrmLeadOpenStage
  proposalValidityDays: number
  notifyProposalExpiry: boolean
  customerInactiveAfterDays: number
  funnelAutomationEnabled: boolean
  funnelAutomationMaxStage: CrmLeadStageValue
  funnelAutomationDisabledEvents: readonly string[]
  funnelAutomationMaxPerLeadPerDay: number
  funnelNotifyOwner: boolean
  goalNotificationsEnabled: boolean
  goalAlertThresholds: number[]
  goalNotifyManagers: boolean
  customerWinbackEnabled: boolean
  customerWinbackCampaignId: string | null
  renewalLeadDays: number
  renewalAutoCreateOpportunity: boolean
  workflowRunRetentionDays: number
  reportsMemberVisibility: CrmReportsMemberVisibility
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
    opportunityOwnerStrategy: z
      .array(CrmOwnerStrategyEnum)
      .max(CRM_OWNER_STRATEGIES.length)
      .refine((order) => new Set(order).size === order.length, {
        message: 'Cada regra de atribuição só pode aparecer uma vez',
      })
      .optional(),
    opportunityOwnerPool: z
      .array(z.string().min(1))
      .max(CRM_OWNER_POOL_MAX)
      .refine((ids) => new Set(ids).size === ids.length, {
        message: 'O rodízio não pode repetir usuários',
      })
      .optional(),
    customerInactiveAfterDays: z
      .number()
      .int('Informe um número inteiro de dias')
      .min(
        CRM_CUSTOMER_INACTIVE_DAYS_MIN,
        `O mínimo é de ${CRM_CUSTOMER_INACTIVE_DAYS_MIN} dias`,
      )
      .max(
        CRM_CUSTOMER_INACTIVE_DAYS_MAX,
        `O máximo é de ${CRM_CUSTOMER_INACTIVE_DAYS_MAX} dias`,
      )
      .optional(),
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
    goalNotificationsEnabled: z.boolean().optional(),
    goalAlertThresholds: GoalAlertThresholdsSchema.optional(),
    goalNotifyManagers: z.boolean().optional(),
    /** Enroll customers that turn INACTIVE in `customerWinbackCampaignId`. */
    customerWinbackEnabled: z.boolean().optional(),
    /** RELATIONSHIP campaign of the win-back; `null` clears it. */
    customerWinbackCampaignId: z.string().min(1).nullable().optional(),
    renewalLeadDays: z
      .number()
      .int('Informe um número inteiro de dias')
      .min(
        CRM_RENEWAL_LEAD_DAYS_MIN,
        `O mínimo é de ${CRM_RENEWAL_LEAD_DAYS_MIN} dias`,
      )
      .max(
        CRM_RENEWAL_LEAD_DAYS_MAX,
        `O máximo é de ${CRM_RENEWAL_LEAD_DAYS_MAX} dias`,
      )
      .optional(),
    renewalAutoCreateOpportunity: z.boolean().optional(),
    workflowRunRetentionDays: z
      .number()
      .int('Informe um número inteiro de dias')
      .min(
        CRM_WORKFLOW_RUN_RETENTION_DAYS_MIN,
        `O mínimo é de ${CRM_WORKFLOW_RUN_RETENTION_DAYS_MIN} dias`,
      )
      .max(
        CRM_WORKFLOW_RUN_RETENTION_DAYS_MAX,
        `O máximo é de ${CRM_WORKFLOW_RUN_RETENTION_DAYS_MAX} dias`,
      )
      .optional(),
    /** Members see only their own row (`OWN`) or the whole team's (`ALL`). */
    reportsMemberVisibility: CrmReportsMemberVisibilityEnum.optional(),
  })
  .refine((dto) => Object.values(dto).some((value) => value !== undefined), {
    message: 'Informe ao menos uma configuração',
  })

export type UpdateCrmSettingsDTO = z.infer<typeof UpdateCrmSettingsSchema>
