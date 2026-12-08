export type CrmBillingTypeDTO = 'ONE_TIME' | 'MONTHLY' | 'YEARLY'

export type CrmCatalogItemKindDTO = 'PRODUCT' | 'SERVICE' | 'PLAN'

export interface CrmProductDTO {
  id: string
  workspaceId: string
  name: string
  sku: string | null
  description: string | null
  unitPrice: number
  currency: string
  billingType: CrmBillingTypeDTO
  kind: CrmCatalogItemKindDTO
  active: boolean
  /** Responsável pelo produto: recebe as oportunidades dele (regra PRODUCT). */
  ownerId: string | null
  teamUserIds: string[]
  position: number
  createdById: string
  updatedById: string | null
  createdAt: string
  updatedAt: string
}
