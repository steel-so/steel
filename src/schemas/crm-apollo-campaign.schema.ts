import z from 'zod'
import { APOLLO_EMPLOYEE_RANGES } from '@/src/lib/integrations/apollo'

/**
 * What the Steel AI sends to build an Apollo campaign preview (ADR 0078):
 * a catalog segment (and optionally a subset of its ACTIVE keywords) plus
 * city, company size and job title. Nothing here spends credits.
 */

const RANGE_VALUES = APOLLO_EMPLOYEE_RANGES.map((s) => s.value) as [
  string,
  ...string[],
]

const tag = z.string().trim().min(1).max(120)

export const ApolloCampaignSpecSchema = z.object({
  /** Free text resolved against the global catalog ("clínicas"). */
  segment: z.string().trim().min(1).max(80).optional(),
  /** Subset of the segment's ACTIVE keywords; anything else is dropped. */
  keywords: z.array(tag).max(30).default([]),
  /** Company city (ex.: "Curitiba, Brazil"). */
  cities: z.array(tag).max(10).default([]),
  /** Company size, as Apollo employee ranges (`11,50`). */
  employeeRanges: z.array(z.enum(RANGE_VALUES)).max(8).default([]),
  /** Job titles of the people to reach (ex.: "Diretor"). */
  titles: z.array(tag).max(10).default([]),
})
export type ApolloCampaignSpec = z.output<typeof ApolloCampaignSpecSchema>

export const APOLLO_PREVIEW_SAMPLE_DEFAULT = 5
export const APOLLO_PREVIEW_SAMPLE_MAX = 10

export const ApolloCampaignPreviewSchema = ApolloCampaignSpecSchema.extend({
  sampleSize: z.coerce
    .number()
    .int()
    .min(1)
    .default(APOLLO_PREVIEW_SAMPLE_DEFAULT)
    .transform((n) => Math.min(n, APOLLO_PREVIEW_SAMPLE_MAX)),
})
export type ApolloCampaignPreviewInput = z.output<
  typeof ApolloCampaignPreviewSchema
>
