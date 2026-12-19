import z from 'zod'
import {
  APOLLO_EMPLOYEE_RANGES,
  APOLLO_MAX_IMPORT,
} from '@/src/lib/integrations/apollo'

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
  /** Only people with a verified or likely-to-engage e-mail. */
  onlyWithEmail: z.boolean().optional(),
})
export type ApolloCampaignSpec = z.output<typeof ApolloCampaignSpecSchema>

export const APOLLO_PREVIEW_SAMPLE_DEFAULT = 10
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

export const APOLLO_DEDUPE_SAMPLE_DEFAULT = 50
export const APOLLO_DEDUPE_SAMPLE_MAX = 100
const DEDUPE_KEYS_MAX = 200

const keyList = z.array(z.string().trim().min(1).max(320)).max(DEDUPE_KEYS_MAX)

/**
 * Duplicate check against the workspace's leads: the Apollo search sample
 * (by Apollo id) and/or contact keys the user already has (e-mails, phones,
 * company domains).
 */
export const ApolloDuplicateCheckSchema = ApolloCampaignSpecSchema.extend({
  sampleSize: z.coerce
    .number()
    .int()
    .min(1)
    .default(APOLLO_DEDUPE_SAMPLE_DEFAULT)
    .transform((n) => Math.min(n, APOLLO_DEDUPE_SAMPLE_MAX)),
  emails: keyList.default([]),
  phones: keyList.default([]),
  domains: keyList.default([]),
})
export type ApolloDuplicateCheckInput = z.output<
  typeof ApolloDuplicateCheckSchema
>

/** True when the spec carries anything to build an Apollo search from. */
export function hasCampaignSpec(spec: ApolloCampaignSpec): boolean {
  return (
    !!spec.segment ||
    spec.keywords.length > 0 ||
    spec.cities.length > 0 ||
    spec.employeeRanges.length > 0 ||
    spec.titles.length > 0
  )
}

/** Cost estimate of importing the people a search would return. */
export const ApolloCostEstimateSchema = ApolloCampaignSpecSchema.extend({
  /** People to import; defaults to every result (up to the import limit). */
  quantity: z.coerce.number().int().min(1).max(APOLLO_MAX_IMPORT).optional(),
  /** Also reveal mobile numbers (+8 credits each). */
  revealPhones: z.boolean().default(false),
})
export type ApolloCostEstimateInput = z.output<typeof ApolloCostEstimateSchema>

/**
 * Import of the people a search finds (`crm_apollo_propose_import`). Only a
 * proposal: the import (the step that spends credits) runs when a human
 * confirms. `quantity` is required and refused above the AI import ceiling.
 */
export const ApolloProposeImportSchema = ApolloCampaignSpecSchema.extend({
  /** People to import (new ones only). */
  quantity: z.coerce.number().int().min(1),
  /** Also reveal mobile numbers (+8 credits each). */
  revealPhones: z.boolean().default(false),
  /** Name of the mailing list that receives the imported people. */
  listName: z.string().trim().min(1).max(200),
})
export type ApolloProposeImportInput = z.output<
  typeof ApolloProposeImportSchema
>
