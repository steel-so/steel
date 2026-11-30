import z from 'zod'

/** One change per call: set/clear the company, or add/remove an opportunity. */
export const UpdateCrmLeadLinksSchema = z
  .object({
    companyId: z.string().min(1).nullable().optional(),
    addOpportunityId: z.string().min(1).optional(),
    removeOpportunityId: z.string().min(1).optional(),
  })
  .refine(
    (v) =>
      [
        v.companyId !== undefined,
        v.addOpportunityId,
        v.removeOpportunityId,
      ].filter(Boolean).length === 1,
    { message: 'Informe uma alteração por vez' },
  )

export type UpdateCrmLeadLinksDTO = z.infer<typeof UpdateCrmLeadLinksSchema>

export const CrmLeadLinkOptionsSchema = z.object({
  kind: z.enum(['company', 'opportunity']),
  q: z.string().trim().max(100).optional(),
})
