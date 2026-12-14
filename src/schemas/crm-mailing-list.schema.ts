import z from 'zod'
import { CRM_LEAD_STAGES } from '@/src/lib/crm-funnel'

export const MAILING_LIST_MEMBER_STATUSES = [
  'ACTIVE',
  'INACTIVE',
  'BLOCKED',
] as const
export const MAILING_LIST_TEMPERATURES = ['COLD', 'WARM', 'HOT'] as const
export const MAILING_LIST_LEAD_STAGES = CRM_LEAD_STAGES

const RatingSchema = z.number().int().min(0).max(10)

export const CreateCrmMailingListSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório').max(200),
  description: z.string().max(1000).optional(),
  rating: RatingSchema.optional(),
})

export type CreateCrmMailingListDTO = z.infer<typeof CreateCrmMailingListSchema>

export const UpdateCrmMailingListSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório').max(200).optional(),
  description: z.string().max(1000).optional(),
  rating: RatingSchema.nullable().optional(),
  archived: z.boolean().optional(),
})

export type UpdateCrmMailingListDTO = z.infer<typeof UpdateCrmMailingListSchema>

export const DuplicateCrmMailingListSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório').max(200).optional(),
  includeMembers: z.boolean().default(true),
})

export type DuplicateCrmMailingListDTO = z.infer<
  typeof DuplicateCrmMailingListSchema
>

export const ListCrmMailingListsQuerySchema = z.object({
  archived: z.enum(['exclude', 'only', 'include']).default('exclude'),
  minRating: z.coerce.number().int().min(0).max(10).optional(),
})

export type ListCrmMailingListsQuery = z.infer<
  typeof ListCrmMailingListsQuerySchema
>

const MemberAttributesShape = {
  name: z.string().max(200).optional(),
  company: z.string().trim().max(200).optional(),
  city: z.string().trim().max(120).optional(),
  state: z.string().trim().max(60).optional(),
  origin: z.string().trim().max(120).optional(),
  temperature: z.enum(MAILING_LIST_TEMPERATURES).optional(),
  leadStage: z.enum(MAILING_LIST_LEAD_STAGES).optional(),
}

export const AddCrmMailingListMemberSchema = z
  .object({
    email: z.email().optional(),
    phone: z.string().trim().min(3).max(40).optional(),
    personId: z.string().optional(),
    leadId: z.string().optional(),
    status: z.enum(MAILING_LIST_MEMBER_STATUSES).optional(),
    ...MemberAttributesShape,
  })
  .refine((member) => member.email || member.phone, {
    message: 'Informe e-mail ou telefone',
    path: ['email'],
  })

export type AddCrmMailingListMemberDTO = z.infer<
  typeof AddCrmMailingListMemberSchema
>

export const UpdateCrmMailingListMemberSchema = z.object({
  status: z.enum(MAILING_LIST_MEMBER_STATUSES).optional(),
  name: z.string().max(200).nullable().optional(),
  company: z.string().trim().max(200).nullable().optional(),
  city: z.string().trim().max(120).nullable().optional(),
  state: z.string().trim().max(60).nullable().optional(),
  origin: z.string().trim().max(120).nullable().optional(),
  temperature: z.enum(MAILING_LIST_TEMPERATURES).nullable().optional(),
  leadStage: z.enum(MAILING_LIST_LEAD_STAGES).nullable().optional(),
})

export type UpdateCrmMailingListMemberDTO = z.infer<
  typeof UpdateCrmMailingListMemberSchema
>

export const MAX_IMPORT_ROWS = 5000

export const ImportCrmMailingListMembersSchema = z.object({
  members: z
    .array(
      z
        .object({
          email: z.string().trim().max(320).optional(),
          phone: z.string().trim().max(40).optional(),
          leadId: z.string().min(1).optional(),
          ...MemberAttributesShape,
        })
        .refine((m) => m.email || m.phone, 'Informe e-mail ou telefone'),
    )
    .min(1, 'Nenhum contato para importar')
    .max(MAX_IMPORT_ROWS, `Importe no máximo ${MAX_IMPORT_ROWS} por vez`),
})

export type ImportCrmMailingListMembersDTO = z.infer<
  typeof ImportCrmMailingListMembersSchema
>

export const ListCrmMailingListMembersQuerySchema = z.object({
  status: z.enum(MAILING_LIST_MEMBER_STATUSES).optional(),
  company: z.string().trim().min(1).optional(),
  location: z.string().trim().min(1).optional(),
  origin: z.string().trim().min(1).optional(),
  temperature: z.enum(MAILING_LIST_TEMPERATURES).optional(),
  leadStage: z.enum(MAILING_LIST_LEAD_STAGES).optional(),
  q: z.string().trim().min(1).optional(),
})

export type ListCrmMailingListMembersQuery = z.infer<
  typeof ListCrmMailingListMembersQuerySchema
>
