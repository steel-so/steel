import { z } from 'zod'
import { BLOCK_REASONS } from '@/src/lib/crm-communication-block/csv'

export const BlockKindSchema = z.enum(['EMAIL', 'PHONE', 'DOMAIN'])
export const BlockScopeSchema = z.enum(['ALL', 'EMAIL', 'WHATSAPP'])
export const BlockReasonSchema = z.enum(BLOCK_REASONS)
export const BlockSourceSchema = z.enum(['USER', 'IMPORT', 'AUTO'])

export const CreateCrmCommunicationBlockSchema = z.object({
  kind: BlockKindSchema,
  value: z.string().trim().min(1, 'Informe o valor').max(255),
  channelScope: BlockScopeSchema.default('ALL'),
  reason: BlockReasonSchema.default('MANUAL'),
  note: z.string().trim().max(500).optional(),
  expiresAt: z.coerce.date().optional(),
})

export const UnblockCrmCommunicationBlockSchema = z.object({
  reason: z.string().trim().min(3, 'Informe o motivo do desbloqueio').max(500),
})

export const ListCrmCommunicationBlocksSchema = z.object({
  search: z.string().trim().max(255).optional(),
  kind: BlockKindSchema.optional(),
  reason: BlockReasonSchema.optional(),
  source: BlockSourceSchema.optional(),
  includeRemoved: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
})

export const ImportCrmCommunicationBlocksSchema = z.object({
  csv: z.string().min(1, 'Envie o conteúdo do CSV').max(2_000_000),
  /** `true` only validates and counts; nothing is written. */
  dryRun: z.boolean().default(false),
})

export const CheckCrmCommunicationBlocksSchema = z.object({
  items: z
    .array(
      z.object({
        key: z.string().min(1).max(100),
        email: z.string().trim().max(255).nullish(),
        phone: z.string().trim().max(40).nullish(),
      }),
    )
    .min(1)
    .max(200),
})

export type CreateCrmCommunicationBlockDTO = z.infer<
  typeof CreateCrmCommunicationBlockSchema
>
export type UnblockCrmCommunicationBlockDTO = z.infer<
  typeof UnblockCrmCommunicationBlockSchema
>
export type ListCrmCommunicationBlocksDTO = z.infer<
  typeof ListCrmCommunicationBlocksSchema
>
export type ImportCrmCommunicationBlocksDTO = z.infer<
  typeof ImportCrmCommunicationBlocksSchema
>
