import { z } from 'zod'

const list = (item: z.ZodString, max: number) =>
  z.array(item).max(max, 'Lista muito longa')

/** Admin edit of a catalog segment. The slug is immutable. */
export const UpdateApolloSegmentSchema = z
  .object({
    name: z.string().trim().min(1, 'Informe o nome').max(80).optional(),
    synonyms: list(z.string().trim().min(1).max(80), 60).optional(),
    naicsCodes: list(
      z.string().regex(/^\d{2,6}(-\d{2,6})?$/, 'NAICS inválido'),
      30,
    ).optional(),
    sicCodes: list(z.string().regex(/^\d{4}$/, 'SIC inválido'), 30).optional(),
    active: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nada para atualizar')
export type UpdateApolloSegmentInput = z.infer<typeof UpdateApolloSegmentSchema>

/**
 * Admin switch of a catalog keyword. DISABLED locks it: the validation job
 * never changes or recounts it. ACTIVE hands it back to the job.
 */
export const UpdateApolloKeywordSchema = z.object({
  status: z.enum(['ACTIVE', 'DISABLED']),
})
export type UpdateApolloKeywordInput = z.infer<typeof UpdateApolloKeywordSchema>
