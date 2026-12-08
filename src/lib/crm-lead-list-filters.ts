import { CRM_LEAD_STAGES, type CrmLeadStageValue } from '@/src/lib/crm-funnel'
import { parseDayKey } from '@/src/lib/crm-reports/filters'

/** Filters the lead list reads from the URL and sends to `GET .../crm/leads`. */
export interface LeadListFilters {
  stage?: CrmLeadStageValue
  ownerId?: string
  /** First civil day (America/Sao_Paulo) of the creation window, `YYYY-MM-DD`. */
  from?: string
  /** Last civil day (America/Sao_Paulo) of the creation window, `YYYY-MM-DD`. */
  to?: string
}

export const LEAD_LIST_FILTER_KEYS = ['stage', 'ownerId', 'from', 'to'] as const

export const MAX_OWNER_ID_LENGTH = 64

type RawParams = Record<string, string | string[] | null | undefined>

const first = (value: string | string[] | null | undefined) =>
  (Array.isArray(value) ? value[0] : value) ?? undefined

export function isLeadStage(value: unknown): value is CrmLeadStageValue {
  return (
    typeof value === 'string' &&
    (CRM_LEAD_STAGES as readonly string[]).includes(value)
  )
}

export const isDayKey = (value: unknown): value is string =>
  typeof value === 'string' && parseDayKey(value) !== null

/** Window of lead creation instants for the civil days `from` and `to`, both inclusive. */
export function leadCreatedRange(
  filters: Pick<LeadListFilters, 'from' | 'to'>,
): { gte?: Date; lte?: Date } {
  const gte = filters.from ? parseDayKey(filters.from) : null
  const lte = filters.to ? parseDayKey(filters.to, true) : null
  return { ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) }
}

/** Reads the drill-down params from a page `searchParams` or a `URLSearchParams`, dropping anything invalid. */
export function parseLeadListFilters(
  input: RawParams | URLSearchParams,
): LeadListFilters {
  const read = (key: string) =>
    input instanceof URLSearchParams
      ? (input.get(key) ?? undefined)
      : first(input[key])
  const stage = read('stage')
  const ownerId = read('ownerId')?.trim()
  const from = read('from')
  const to = read('to')
  return {
    ...(isLeadStage(stage) ? { stage } : {}),
    ...(ownerId && ownerId.length <= MAX_OWNER_ID_LENGTH ? { ownerId } : {}),
    ...(isDayKey(from) ? { from } : {}),
    ...(isDayKey(to) ? { to } : {}),
  }
}

/** Serializes the active filters, in a fixed key order, for the API query and the page URL. */
export function leadListSearchParams(
  filters: LeadListFilters,
): URLSearchParams {
  const params = new URLSearchParams()
  for (const key of LEAD_LIST_FILTER_KEYS) {
    const value = filters[key]
    if (value) params.set(key, value)
  }
  return params
}
