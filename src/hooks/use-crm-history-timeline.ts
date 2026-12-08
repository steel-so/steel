import { useInfiniteQuery } from '@tanstack/react-query'
import type { TimelinePageDTO } from '@/src/lib/crm-timeline/timeline'
import type {
  TimelineCategory,
  TimelineEntityType,
} from '@/src/lib/crm-timeline/types'
import { apiFetch } from './_fetch'

export type CrmTimelineEntity = {
  type: TimelineEntityType
  id: string
  /** Customers only: the customer is a company or a person. */
  kind?: 'COMPANY' | 'PERSON'
}

export interface CrmTimelineFilters {
  categories: TimelineCategory[]
  from?: string
  to?: string
  actor?: string
}

const SEGMENT: Record<TimelineEntityType, string> = {
  LEAD: 'leads',
  PERSON: 'people',
  COMPANY: 'companies',
  OPPORTUNITY: 'opportunities',
  CUSTOMER: 'customers',
}

export function crmTimelineUrl(
  workspaceId: string,
  entity: CrmTimelineEntity,
  filters: CrmTimelineFilters,
  extra: { cursor?: string | null; format?: 'csv' } = {},
): string {
  const params = new URLSearchParams()
  if (filters.categories.length > 0)
    params.set('categories', filters.categories.join(','))
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  if (filters.actor) params.set('actor', filters.actor)
  if (entity.kind) params.set('kind', entity.kind)
  if (extra.cursor) params.set('cursor', extra.cursor)
  if (extra.format) params.set('format', extra.format)
  const query = params.toString()
  return `/api/workspaces/${workspaceId}/crm/${SEGMENT[entity.type]}/${entity.id}/timeline${query ? `?${query}` : ''}`
}

/** Pages of the record's history (see `CrmTimelineService`). */
export function useCrmHistoryTimeline(
  workspaceId: string,
  entity: CrmTimelineEntity,
  filters: CrmTimelineFilters,
) {
  return useInfiniteQuery({
    queryKey: ['crm-history-timeline', workspaceId, entity, filters],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      apiFetch<TimelinePageDTO>(
        crmTimelineUrl(workspaceId, entity, filters, { cursor: pageParam }),
        undefined,
        'Erro ao buscar o histórico',
      ),
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    enabled: !!workspaceId && !!entity.id,
  })
}
