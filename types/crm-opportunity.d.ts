import type { CrmOpportunityLossReasonValue } from '@/src/lib/crm-opportunity-loss-reason'
import type { CrmOpportunityKindValue } from '@/src/lib/crm-opportunity-kind'
import type { CrmBillingTypeDTO } from './crm-product'

export type CrmOpportunityLossReasonDTO = CrmOpportunityLossReasonValue

export interface CrmOpportunityDTO {
  id: string
  name: string
  amount: number | null
  probability: number | null
  closeDate: string | null
  pipelineId: string
  stageId: string
  companyId: string | null
  /** Lead the opportunity belongs to (a lead can have many). */
  leadId: string | null
  /** Primary product of the negotiation. */
  productId: string | null
  pointOfContactId: string | null
  ownerId: string | null
  /** Regra que atribuiu o responsável na criação; limpa em troca manual. */
  ownerStrategy: 'PORTFOLIO' | 'PRODUCT' | 'ROUND_ROBIN' | null
  source: string | null
  workspaceId: string
  createdById: string
  updatedById: string | null
  position: number
  createdAt: string
  updatedAt: string
  /** Quando entrou numa etapa ganha (limpo ao sair dela). */
  wonAt: string | null
  /** Última troca de etapa. */
  stageChangedAt: string | null
  /** Motivo da perda (só em etapa LOST). */
  lossReason: CrmOpportunityLossReasonDTO | null
  lossDetail: string | null
  /** Data de retomada, só para PROJECT_POSTPONED. */
  lossResumeAt: string | null
  /** Por que o negócio existe (novo, upsell, cross-sell ou renovação). */
  kind: CrmOpportunityKindValue
  /** Cliente do negócio de expansão ou renovação. */
  customerId: string | null
  /** Contrato que a renovação renova. */
  renewalContractId: string | null
  /** Valores de campos customizados achatados, chave `cf_<definitionId>`. */
  customFields?: Record<string, unknown>
  /** Linked catalog items, as listed by the opportunities table. */
  lineItems?: CrmOpportunityLineItemSummaryDTO[]
}

export interface CrmOpportunityLineItemSummaryDTO {
  id: string
  productId: string | null
  name: string
}

export interface CrmOpportunityLineItemDTO {
  id: string
  opportunityId: string
  productId: string | null
  name: string
  quantity: number
  unitPrice: number
  discountPct: number
  billingType: CrmBillingTypeDTO
  total: number
  position: number
  createdAt: string
  updatedAt: string
}

export interface CrmOpportunityReopeningDTO {
  id: string
  opportunityId: string
  reason: string
  previousStageId: string
  toStageId: string
  previousLossReason: CrmOpportunityLossReasonDTO | null
  previousLossDetail: string | null
  reopenedById: string
  createdAt: string
}
