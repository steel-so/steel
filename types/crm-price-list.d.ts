export interface CrmPriceListItemDTO {
  id: string
  priceListId: string
  productId: string
  price: number
  validFrom: string | null
  validUntil: string | null
}

export interface CrmPriceListDTO {
  id: string
  workspaceId: string
  name: string
  currency: string
  active: boolean
  validFrom: string | null
  validUntil: string | null
  createdById: string
  createdAt: string
  updatedAt: string
  items: CrmPriceListItemDTO[]
}

export interface CrmResolvedPriceDTO {
  productId: string
  unitPrice: number
  source: 'PRICE_LIST' | 'CATALOG'
  priceListId: string | null
  currency: string
}
