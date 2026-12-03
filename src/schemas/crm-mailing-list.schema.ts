import z from 'zod'

export const CreateCrmMailingListSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório').max(200),
  description: z.string().max(1000).optional(),
})

export type CreateCrmMailingListDTO = z.infer<typeof CreateCrmMailingListSchema>

export const UpdateCrmMailingListSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório').max(200).optional(),
  description: z.string().max(1000).optional(),
})

export type UpdateCrmMailingListDTO = z.infer<typeof UpdateCrmMailingListSchema>

export const AddCrmMailingListMemberSchema = z
  .object({
    email: z.email().optional(),
    phone: z.string().trim().min(3).max(40).optional(),
    name: z.string().max(200).optional(),
    personId: z.string().optional(),
  })
  .refine((member) => member.email || member.phone, {
    message: 'Informe e-mail ou telefone',
    path: ['email'],
  })

export type AddCrmMailingListMemberDTO = z.infer<
  typeof AddCrmMailingListMemberSchema
>
