import { z } from 'zod'

/** Contrato do Forecast (previsão de receita por responsável e período). */

export const ForecastRowSchema = z.object({
  ownerId: z.string().nullable(),
  ownerName: z.string(),
  periodKey: z.string(),
  /** Receita já ganha (etapas WON) no período. */
  wonAmount: z.number(),
  /** Pipeline aberto ponderado: Σ(amount × probability/100). */
  weightedOpenAmount: z.number(),
  /** Previsão = ganho + pipeline ponderado. */
  forecastAmount: z.number(),
  openCount: z.number(),
  wonCount: z.number(),
  /** Meta do responsável no período (0 quando não definida). */
  quotaAmount: z.number(),
  /** forecast / meta em %, ou null quando não há meta. */
  attainmentPct: z.number().nullable(),
})

export const ForecastNoCloseDateItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  ownerId: z.string().nullable(),
  ownerName: z.string(),
  amount: z.number().nullable(),
  probability: z.number(),
  stageName: z.string(),
})

/**
 * Data-quality bucket: open deals with no close date. They sit outside every
 * period, so the totals below show what the forecast is missing.
 */
export const ForecastNoCloseDateSchema = z.object({
  count: z.number(),
  amount: z.number(),
  weightedAmount: z.number(),
  items: z.array(ForecastNoCloseDateItemSchema),
})

export const ForecastSchema = z.object({
  period: z.enum(['MONTH', 'QUARTER']),
  rows: z.array(ForecastRowSchema),
  noCloseDate: ForecastNoCloseDateSchema,
})

export const GetCrmForecastSchema = z.object({
  period: z.enum(['MONTH', 'QUARTER']).default('MONTH'),
})

export type ForecastNoCloseDate = z.infer<typeof ForecastNoCloseDateSchema>
export type ForecastRow = z.infer<typeof ForecastRowSchema>
export type ForecastDTO = z.infer<typeof ForecastSchema>
export type GetCrmForecastDTO = z.infer<typeof GetCrmForecastSchema>
