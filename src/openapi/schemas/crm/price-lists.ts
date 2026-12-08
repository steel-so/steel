import { z } from 'zod'
import { dto } from '../../common'

/** DTOs das tabelas de preço (`types/crm-price-list.d.ts`). */

const dateTime = () => z.iso.datetime()

export const CrmPriceListItemDTO = dto(
  'CrmPriceListItem',
  z.object({
    id: z.string(),
    priceListId: z.string(),
    productId: z.string(),
    price: z
      .number()
      .meta({ description: 'Preço unitário na moeda da tabela.' }),
    validFrom: dateTime().nullable(),
    validUntil: dateTime().nullable(),
  }),
)

export const CrmPriceListDTO = dto(
  'CrmPriceList',
  z.object({
    id: z.string(),
    workspaceId: z.string(),
    name: z.string(),
    currency: z
      .string()
      .meta({ description: 'Código da moeda, `BRL` por padrão.' }),
    active: z.boolean(),
    validFrom: dateTime().nullable(),
    validUntil: dateTime().nullable(),
    createdById: z.string(),
    createdAt: dateTime(),
    updatedAt: dateTime(),
    items: z.array(CrmPriceListItemDTO),
  }),
)

export const CrmResolvedPriceDTO = dto(
  'CrmResolvedPrice',
  z.object({
    productId: z.string(),
    unitPrice: z.number(),
    source: z.enum(['PRICE_LIST', 'CATALOG']).meta({
      description: 'De onde veio o preço: da tabela ou do catálogo.',
    }),
    priceListId: z.string().nullable(),
    currency: z.string(),
  }),
)
