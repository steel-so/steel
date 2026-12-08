export interface DrillDownRange {
  from: string
  to: string
}

/**
 * Link to the lead list narrowed to a stage and/or an owner in the report
 * period. The list does not read these params yet; they are the contract the
 * list can adopt without changing the report.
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
