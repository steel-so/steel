import z from 'zod'
import { clearableText } from '@/src/schemas/clearable.schema'

const CatalogItemKindSchema = z.enum(['PRODUCT', 'SERVICE', 'PLAN'])

export const CreateCrmProductSchema = z
  .object({
    name: z.string().min(1, 'Nome é obrigatório').max(200),
    sku: z.string().max(100).optional(),
    description: z.string().max(2000).optional(),
    unitPrice: z.number().min(0).default(0),
    currency: z.string().max(10).default('BRL'),
    billingType: z.enum(['ONE_TIME', 'MONTHLY', 'YEARLY']).default('ONE_TIME'),
    kind: CatalogItemKindSchema.default('PRODUCT'),
    active: z.boolean().default(true),
    ownerId: z.string().min(1).nullish(),
    teamUserIds: z.array(z.string().min(1)).max(50).optional(),
  })
  .refine((dto) => dto.kind !== 'PLAN' || dto.billingType !== 'ONE_TIME', {
    message: 'Um plano precisa de período de cobrança mensal ou anual',
    path: ['billingType'],
  })

export type CreateCrmProductDTO = z.infer<typeof CreateCrmProductSchema>

export const UpdateCrmProductSchema = z
  .object({
    name: z.string().min(1, 'Nome é obrigatório').max(200).optional(),
    // Opcionais limpáveis: null (ou '') apaga o valor.
    sku: clearableText(100),
    description: clearableText(2000),
    unitPrice: z.number().min(0).optional(),
    currency: z.string().max(10).optional(),
    billingType: z.enum(['ONE_TIME', 'MONTHLY', 'YEARLY']).optional(),
    kind: CatalogItemKindSchema.optional(),
    active: z.boolean().optional(),
    ownerId: z.string().min(1).nullable().optional(),
    teamUserIds: z.array(z.string().min(1)).max(50).optional(),
  })
  .refine((dto) => dto.kind !== 'PLAN' || dto.billingType !== 'ONE_TIME', {
    message: 'Um plano precisa de período de cobrança mensal ou anual',
    path: ['billingType'],
  })

export type UpdateCrmProductDTO = z.infer<typeof UpdateCrmProductSchema>

export const ListCrmProductsSchema = z.object({
  active: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  kind: CatalogItemKindSchema.optional(),
})

export type ListCrmProductsDTO = z.infer<typeof ListCrmProductsSchema>

export const ReorderCrmProductsSchema = z.object({
  orderedIds: z.array(z.string()).min(1),
})

export type ReorderCrmProductsDTO = z.infer<typeof ReorderCrmProductsSchema>
