export interface DrillDownRange {
  from: string
  to: string
}

/**
 * Link to the lead list narrowed to a stage and/or an owner in the report
 * period. The list reads them from the URL (see `parseLeadListFilters`) and
 * filters on the lead creation day in America/Sao_Paulo.
 */
export function leadsHref(
  slug: string,
  range: DrillDownRange,
  filters: { stage?: string; ownerId?: string } = {},
): string {
  const params = new URLSearchParams()
  if (filters.stage) params.set('stage', filters.stage)
  if (filters.ownerId) params.set('ownerId', filters.ownerId)
  params.set('from', range.from)
  params.set('to', range.to)
  return `/${slug}/crm/leads?${params.toString()}`
}
