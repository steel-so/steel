import { z } from 'zod'
import { dto } from '../../common'

/** DTOs do catálogo de produtos do CRM (`types/crm-product.d.ts`). */

export const CrmBillingTypeEnum = z
  .enum(['ONE_TIME', 'MONTHLY', 'YEARLY'])
  .meta({ description: 'Cobrança: avulsa, mensal ou anual.' })

export const CrmCatalogItemKindEnum = z
  .enum(['PRODUCT', 'SERVICE', 'PLAN'])
  .meta({ description: 'Tipo do item do catálogo: produto ou serviço.' })

export const CrmProductDTO = dto(
  'CrmProduct',
  z.object({
    id: z.string().meta({ example: 'ckw1prod0000ab7d3k1e5xyz' }),
    workspaceId: z.string(),
    name: z.string().meta({ example: 'Licença ServiceDesk' }),
    sku: z.string().nullable().meta({
      description: 'Código do produto — único no workspace quando informado.',
      example: 'SD-LIC-01',
    }),
    description: z.string().nullable(),
    unitPrice: z.number().meta({ example: 199.9 }),
    currency: z.string().meta({ example: 'BRL' }),
    billingType: CrmBillingTypeEnum,
    kind: CrmCatalogItemKindEnum,
    active: z.boolean(),
    ownerId: z.string().nullable().meta({
      description:
        'Responsável pelo produto: recebe as oportunidades cujo primeiro produto é este, quando a regra `PRODUCT` está ativa.',
    }),
    teamUserIds: z.array(z.string()).meta({
      description: 'Equipe do produto (ids de usuários).',
    }),
    position: z.number(),
    createdById: z.string(),
    updatedById: z.string().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }),
)

export const CrmProductRelationDTO = dto(
  'CrmProductRelation',
  z.object({
    id: z.string(),
    productId: z.string(),
    relatedProductId: z.string(),
    relatedProductName: z.string(),
    relation: z
      .enum(['COMPLEMENT', 'UPGRADE', 'CROSS_SELL'])
      .meta({ description: 'Complemento, upgrade ou venda cruzada.' }),
    minContractAgeDays: z.number().int().nullable(),
    note: z.string().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }),
)
