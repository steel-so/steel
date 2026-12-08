import type { CrmTimelineEvent } from '@prisma/client'
import { maskSnapshot } from '../diff'
import type {
  TimelineCategory,
  TimelineEntry,
  TimelineJson,
  TimelineOrigin,
  TimelineRef,
} from '../types'
import { TIMELINE_CATEGORIES } from '../types'
import { entry, type TimelineSource, windowFilter } from './shared'

/** Row of the event table as a timeline entry (also used by tests). */
export function eventRowToEntry(row: CrmTimelineEvent): TimelineEntry {
  const anonymized = row.anonymizedAt !== null
  const related = Array.isArray(row.relatedEntities)
    ? (row.relatedEntities as unknown as TimelineRef[])
    : []
  return entry('event', row.id, {
    category: row.category as TimelineCategory,
    action: row.action,
    summary: anonymized
      ? 'Registro anonimizado a pedido do titular'
      : (row.summary ?? row.action),
    occurredAt: row.occurredAt,
    actorId: row.actorId,
    actorLabel: row.actorLabel || null,
    origin: row.origin as TimelineOrigin,
    source: row.source,
    before: anonymized ? null : maskSnapshot(row.before as TimelineJson | null),
    after: anonymized ? null : maskSnapshot(row.after as TimelineJson | null),
    link: related[0] ?? null,
    dedupeKey:
      row.refType && row.refId ? `${row.refType}:${row.refId}` : undefined,
  })
}

/** Facts no source table keeps: field changes, removals, reversals. */
export const eventTableSource: TimelineSource = {
  id: 'event',
  entities: ['LEAD', 'PERSON', 'COMPANY', 'OPPORTUNITY', 'CUSTOMER'],
  categories: TIMELINE_CATEGORIES,
  async fetch(db, scope, q) {
    const rows = await db.crmTimelineEvent.findMany({
      where: {
        workspaceId: scope.workspaceId,
        entityType: scope.entityType,
        entityId: scope.entityId,
        occurredAt: windowFilter(q),
        ...(q.categories?.length ? { category: { in: q.categories } } : {}),
      },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: q.limit,
    })
    return rows.map(eventRowToEntry)
  },
}
