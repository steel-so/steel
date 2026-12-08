import z from 'zod'

/**
 * Product relations (CRM > Produtos): what the manager says goes with a
 * product. They feed the expansion suggestions of the customer page.
 */

export const CRM_PRODUCT_RELATION_KINDS = [
  'COMPLEMENT',
  'UPGRADE',
  'CROSS_SELL',
] as const
export type CrmProductRelationKindValue =
  (typeof CRM_PRODUCT_RELATION_KINDS)[number]

const Id = z.string().trim().min(1).max(64)

export const CreateCrmProductRelationSchema = z.object({
  relatedProductId: Id,
  relation: z.enum(CRM_PRODUCT_RELATION_KINDS),
  minContractAgeDays: z.number().int().min(0).max(3650).nullish(),
  note: z.string().trim().max(500).nullish(),
})
export type CreateCrmProductRelationDTO = z.infer<
  typeof CreateCrmProductRelationSchema
>

export const UpdateCrmProductRelationSchema = z
  .object({
    relation: z.enum(CRM_PRODUCT_RELATION_KINDS),
    minContractAgeDays: z.number().int().min(0).max(3650).nullable(),
    note: z.string().trim().max(500).nullable(),
  })
  .partial()
  .refine((dto) => Object.values(dto).some((value) => value !== undefined), {
    message: 'Informe ao menos um campo',
  })
export type UpdateCrmProductRelationDTO = z.infer<
  typeof UpdateCrmProductRelationSchema
>

export interface CrmProductRelationDTO {
  id: string
  productId: string
  relatedProductId: string
  relatedProductName: string
  relation: CrmProductRelationKindValue
  minContractAgeDays: number | null
  note: string | null
  createdAt: string
  updatedAt: string
}
