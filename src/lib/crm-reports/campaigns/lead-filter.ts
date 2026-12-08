import { normalizeLeadOrigin } from '@/src/lib/crm-lead-origin'
import type { ReportFilters } from '@/src/lib/crm-reports/types'

export interface LeadFacts {
  id: string
  temperature: 'COLD' | 'WARM' | 'HOT' | 'QUALIFIED'
  stage: string
  source: string | null
  segment: string | null
  state: string | null
  ownerId: string | null
}

export interface LeadFilterContext {
  /** Union of the members of the selected teams. */
  teamMemberIds: ReadonlySet<string>
  /** Statuses of the customers created from each lead. */
  customerStatusByLead: ReadonlyMap<string, readonly string[]>
}

const nonEmpty = <T>(list: T[] | undefined): list is T[] =>
  Array.isArray(list) && list.length > 0

/** Does any filter narrow the contacts (not only the campaigns)? */
export function hasLeadFilters(filters: ReportFilters): boolean {
  return (
    nonEmpty(filters.origins) ||
    nonEmpty(filters.segments) ||
    nonEmpty(filters.stages) ||
    nonEmpty(filters.temperatures) ||
    nonEmpty(filters.states) ||
    nonEmpty(filters.userIds) ||
    nonEmpty(filters.teamIds) ||
    nonEmpty(filters.customerStatus)
  )
}

const fold = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()

export function leadMatches(
  lead: LeadFacts,
  filters: ReportFilters,
  context: LeadFilterContext,
): boolean {
  if (nonEmpty(filters.origins)) {
    const origin = lead.source ? normalizeLeadOrigin(lead.source) : null
    if (typeof origin !== 'string' || !filters.origins.includes(origin))
      return false
  }
  if (nonEmpty(filters.segments)) {
    const wanted = new Set(filters.segments.map(fold))
    if (!lead.segment || !wanted.has(fold(lead.segment))) return false
  }
  if (nonEmpty(filters.stages) && !filters.stages.includes(lead.stage)) {
    return false
  }
  if (
    nonEmpty(filters.temperatures) &&
    !(filters.temperatures as string[]).includes(lead.temperature)
  ) {
    return false
  }
  if (nonEmpty(filters.states)) {
    const wanted = new Set(filters.states.map((state) => state.toUpperCase()))
    if (!lead.state || !wanted.has(lead.state.toUpperCase())) return false
  }
  if (nonEmpty(filters.userIds)) {
    if (!lead.ownerId || !filters.userIds.includes(lead.ownerId)) return false
  }
  if (nonEmpty(filters.teamIds)) {
    if (!lead.ownerId || !context.teamMemberIds.has(lead.ownerId)) return false
  }
  if (nonEmpty(filters.customerStatus)) {
    const statuses = context.customerStatusByLead.get(lead.id) ?? []
    const wanted = filters.customerStatus as string[]
    if (!statuses.some((status) => wanted.includes(status))) return false
  }
  return true
}
