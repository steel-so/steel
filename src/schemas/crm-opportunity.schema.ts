import z from 'zod'
import { CRM_OPPORTUNITY_KINDS } from '@/src/lib/crm-opportunity-kind'
import { CRM_OPPORTUNITY_LOSS_REASONS } from '@/src/lib/crm-opportunity-loss-reason'
import { clearableText } from '@/src/schemas/clearable.schema'
import { CustomFieldsInputSchema } from '@/src/schemas/crm-custom-field.schema'

/**
 * Catalog item (product or service) linked to an opportunity at creation time.
 * Name, price and billing are snapshotted from the catalog item unless sent.
 */
export const CrmOpportunityLossReasonSchema = z.enum(
  CRM_OPPORTUNITY_LOSS_REASONS,
)

/**
 * Loss data sent when the opportunity lands in a LOST-category stage. The
 * resume date only applies to PROJECT_POSTPONED (the service drops it
 * otherwise).
 */
const lossFields = {
  lossReason: CrmOpportunityLossReasonSchema.optional(),
  lossDetail: z.string().trim().max(1000).nullable().optional(),
  lossResumeAt: z.coerce.date().nullable().optional(),
}

export const CreateCrmOpportunityLinkedItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().min(1).default(1),
  discountPct: z.number().min(0).max(100).default(0),
  unitPrice: z.number().min(0).optional(),
})

export type CreateCrmOpportunityLinkedItemDTO = z.infer<
  typeof CreateCrmOpportunityLinkedItemSchema
>

export const CreateCrmOpportunitySchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório').max(200),
  amount: z.number().min(0).optional(),
  probability: z.number().int().min(0).max(100).optional(),
  closeDate: z.coerce.date().optional(),
  // Pipeline/etapa são opcionais: quando omitidos, o service resolve o
  // pipeline padrão da workspace e sua primeira etapa. Se stageId é
  // informado, pipelineId também deve ser — o service valida essa
  // combinação e que a etapa pertence ao pipeline informado.
  pipelineId: z.string().min(1).optional(),
  stageId: z.string().min(1).optional(),
  companyId: z.string().optional(),
  // Lead the opportunity belongs to; a lead can have several (0..N).
  leadId: z.string().min(1).optional(),
  // Primary product; defaults to the first line item's product.
  productId: z.string().min(1).optional(),
  // Opt out of the one-open-opportunity-per-lead-and-product guard.
  allowDuplicateProduct: z.boolean().optional(),
  pointOfContactId: z.string().optional(),
  ownerId: z.string().optional(),
  source: z.string().max(100).optional(),
  customFields: CustomFieldsInputSchema.optional(),
  ...lossFields,
  // Customer growth: why the deal exists and the customer/contract it is for.
  kind: z.enum(CRM_OPPORTUNITY_KINDS).optional(),
  customerId: z.string().min(1).optional(),
  renewalContractId: z.string().min(1).optional(),
  renewalTermEnd: z.coerce.date().optional(),
  // Products/services linked at creation; each becomes a line item. When
  // `amount` is omitted it defaults to the sum of the line item totals.
  lineItems: z.array(CreateCrmOpportunityLinkedItemSchema).max(100).optional(),
})

export type CreateCrmOpportunityDTO = z.infer<typeof CreateCrmOpportunitySchema>

export const UpdateCrmOpportunitySchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório').max(200).optional(),
  amount: z.number().min(0).nullable().optional(),
  probability: z.number().int().min(0).max(100).nullable().optional(),
  closeDate: z.coerce.date().nullable().optional(),
  pipelineId: z.string().min(1).optional(),
  stageId: z.string().min(1).optional(),
  // Nullable: colunas limpáveis na grade (enviam null para desvincular).
  companyId: z.string().nullable().optional(),
  leadId: z.string().min(1).nullable().optional(),
  productId: z.string().min(1).nullable().optional(),
  allowDuplicateProduct: z.boolean().optional(),
  pointOfContactId: z.string().nullable().optional(),
  ownerId: z.string().nullable().optional(),
  source: clearableText(100),
  customFields: CustomFieldsInputSchema.optional(),
  ...lossFields,
})

export type UpdateCrmOpportunityDTO = z.infer<typeof UpdateCrmOpportunitySchema>

export const ReopenCrmOpportunitySchema = z.object({
  reason: z.string().trim().min(1, 'Informe o motivo da reabertura').max(1000),
  // Open stage to reopen into; defaults to the pipeline's first OPEN stage.
  stageId: z.string().min(1).optional(),
  allowDuplicateProduct: z.boolean().optional(),
})

export type ReopenCrmOpportunityDTO = z.infer<typeof ReopenCrmOpportunitySchema>

export const ReorderCrmOpportunitiesSchema = z.object({
  // Quando omitido, reordena globalmente (usado pela grade genérica); quando
  // informado, reordena apenas dentro dessa etapa (usado por uma eventual
  // visão em quadro/Kanban).
  stageId: z.string().min(1).optional(),
  orderedIds: z.array(z.string()).min(1),
})

export type ReorderCrmOpportunitiesDTO = z.infer<
  typeof ReorderCrmOpportunitiesSchema
>

export const CreateCrmOpportunityLineItemSchema = z.object({
  productId: z.string().optional(),
  name: z.string().min(1, 'Nome é obrigatório').max(200),
  quantity: z.number().int().min(1).default(1),
  unitPrice: z.number().min(0).default(0),
  discountPct: z.number().min(0).max(100).default(0),
  billingType: z.enum(['ONE_TIME', 'MONTHLY', 'YEARLY']).default('ONE_TIME'),
})

export type CreateCrmOpportunityLineItemDTO = z.infer<
  typeof CreateCrmOpportunityLineItemSchema
>

export const UpdateCrmOpportunityLineItemSchema = z.object({
  // Trocar o produto é uma atualização atômica do item: string vincula (e
  // copia nome/preço/cobrança do produto, salvo se enviados), null desvincula.
  productId: z.string().min(1).nullable().optional(),
  name: z.string().min(1, 'Nome é obrigatório').max(200).optional(),
  quantity: z.number().int().min(1).optional(),
  unitPrice: z.number().min(0).optional(),
  discountPct: z.number().min(0).max(100).optional(),
  billingType: z.enum(['ONE_TIME', 'MONTHLY', 'YEARLY']).optional(),
})

export type UpdateCrmOpportunityLineItemDTO = z.infer<
  typeof UpdateCrmOpportunityLineItemSchema
>
