import type { CrmBillingTypeDTO } from './crm-product'

export interface CrmOpportunityDTO {
  id: string
  name: string
  amount: number | null
  probability: number | null
  closeDate: string | null
  pipelineId: string
  stageId: string
  companyId: string | null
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
