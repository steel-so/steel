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
  position: number
  createdById: string
  updatedById: string | null
  createdAt: string
  updatedAt: string
}
