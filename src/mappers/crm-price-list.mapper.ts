import type { CrmPriceList, CrmPriceListItem } from '@prisma/client'
import type {
  CrmPriceListDTO,
  CrmPriceListItemDTO,
} from '@/types/crm-price-list'

export function toCrmPriceListItemDTO(
  item: CrmPriceListItem,
): CrmPriceListItemDTO {
  return {
    id: item.id,
    priceListId: item.priceListId,
    productId: item.productId,
    price: Number(item.price),
    validFrom: item.validFrom ? item.validFrom.toISOString() : null,
    validUntil: item.validUntil ? item.validUntil.toISOString() : null,
  }
}

export function toCrmPriceListDTO(
  list: CrmPriceList & { items?: CrmPriceListItem[] },
): CrmPriceListDTO {
  return {
    id: list.id,
    workspaceId: list.workspaceId,
    name: list.name,
    currency: list.currency,
    active: list.active,
    validFrom: list.validFrom ? list.validFrom.toISOString() : null,
    validUntil: list.validUntil ? list.validUntil.toISOString() : null,
    createdById: list.createdById,
    createdAt: list.createdAt.toISOString(),
    updatedAt: list.updatedAt.toISOString(),
    items: (list.items ?? []).map(toCrmPriceListItemDTO),
  }
}
