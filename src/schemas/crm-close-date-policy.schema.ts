import z from 'zod'

export const UpdateCrmCloseDatePolicySchema = z
  .object({
    warningEnabled: z.boolean().optional(),
    lateStageProbability: z
      .number()
      .int('Informe um número inteiro')
      .min(1, 'Mínimo de 1%')
      .max(100, 'Máximo de 100%')
      .optional(),
  })
  .refine((dto) => Object.values(dto).some((value) => value !== undefined), {
    message: 'Informe ao menos uma configuração',
  })

export type UpdateCrmCloseDatePolicyDTO = z.infer<
  typeof UpdateCrmCloseDatePolicySchema
>

export const CrmCloseDatePolicySchema = z.object({
  warningEnabled: z.boolean(),
  lateStageProbability: z.number(),
})

/** Expected close date and weighted value of one opportunity. */
export const CrmOpportunityCloseForecastSchema = z.object({
  opportunityId: z.string(),
  closeDate: z.string().nullable(),
  amount: z.number().nullable(),
  probability: z.number(),
  weightedAmount: z.number(),
  stageName: z.string(),
  /** Late stage without a close date, per the workspace policy. */
  missingCloseDateWarning: z.boolean(),
  policy: CrmCloseDatePolicySchema,
})

export type CrmOpportunityCloseForecastDTO = z.infer<
  typeof CrmOpportunityCloseForecastSchema
>
