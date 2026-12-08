import { logger } from '@/lib/axiom/logger'
import { describeDiff, maskSnapshot } from './diff'
import { describeSource, fallbackActorLabel } from './labels'
import { encodeCursor, mergeEntries } from './merge'
import { TIMELINE_SOURCES } from './registry'
import type { SourceQuery, TimelineDb, TimelineSource } from './sources/shared'
import {
  TIMELINE_DEFAULT_LIMIT,
  TIMELINE_MAX_LIMIT,
  type TimelineCategory,
  type TimelineCursor,
  type TimelineEntry,
  type TimelineJson,
  type TimelineOrigin,
  type TimelineRef,
  type TimelineScope,
} from './types'

export interface TimelineEntryDTO {
  id: string
  category: TimelineCategory
  action: string
  summary: string
  occurredAt: string
  actor: { id: string | null; label: string; origin: TimelineOrigin }
  origin: TimelineOrigin
  /** Where it happened, readable (`Formulário`, `API`, `WhatsApp`...). */
  channel: string
  source: string | null
  before: TimelineJson | null
  after: TimelineJson | null
  /** Readable field-by-field before/after. */
  diff: { label: string; before: string; after: string }[]
  snippet: string | null
  link: TimelineRef | null
}

export interface TimelinePageDTO {
  items: TimelineEntryDTO[]
  nextCursor: string | null
}

export interface TimelineListOptions {
  categories?: TimelineCategory[]
  from?: Date
  to?: Date
  cursor?: TimelineCursor | null
  limit?: number
  /** A user id, or `automation` / `system` / `ai` / `api` / `import` / `webhook`. */
  actor?: string
}

export function clampLimit(limit: number | undefined): number {
  if (!limit || limit < 1) return TIMELINE_DEFAULT_LIMIT
  return Math.min(limit, TIMELINE_MAX_LIMIT)
}

function olderOf(a: Date | undefined, b: Date | undefined): Date | undefined {
  if (a && b) return a < b ? a : b
  return a ?? b
}

export function toDTO(
  item: TimelineEntry,
  userNames: Map<string, string>,
): TimelineEntryDTO {
  const label =
    item.actorLabel ||
    (item.actorId ? userNames.get(item.actorId) : undefined) ||
    fallbackActorLabel(item.origin)
  const before = maskSnapshot(item.before)
  const after = maskSnapshot(item.after)
  return {
    id: item.id,
    category: item.category,
    action: item.action,
    summary: item.summary,
    occurredAt: item.occurredAt.toISOString(),
    actor: { id: item.actorId, label, origin: item.origin },
    origin: item.origin,
    channel: describeSource(item.source, item.origin),
    source: item.source,
    before,
    after,
    diff: item.before || item.after ? describeDiff(before, after) : [],
    snippet: item.snippet ?? null,
    link: item.link ?? null,
  }
}

async function runSources(
  db: TimelineDb,
  scope: TimelineScope,
  query: SourceQuery,
  sources: TimelineSource[],
): Promise<TimelineEntry[][]> {
  const wanted = query.categories?.length ? new Set(query.categories) : null
  const active = sources.filter(
    (s) =>
      s.entities.includes(scope.entityType) &&
      (!wanted || s.categories.some((c) => wanted.has(c))),
  )
  const settled = await Promise.allSettled(
    active.map((source) => source.fetch(db, scope, query)),
  )
  return settled.map((result, index) => {
    if (result.status === 'fulfilled') return result.value
    // A broken source must not blank the whole timeline.
    logger.warn('crm_timeline.source_failed', {
      source: active[index].id,
      reason:
        result.reason instanceof Error
          ? result.reason.message
          : String(result.reason),
    })
    return []
  })
}

async function actorNames(
  db: TimelineDb,
  entries: TimelineEntry[],
): Promise<Map<string, string>> {
  const ids = [
    ...new Set(
      entries
        .filter((e) => e.actorId && !e.actorLabel)
        .map((e) => e.actorId as string),
    ),
  ]
  if (ids.length === 0) return new Map()
  const users = await db.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true },
  })
  return new Map(users.map((u) => [u.id, u.name ?? '']))
}

/** One page of a resolved scope (no authorization: callers did that). */
export async function buildTimelinePage(
  db: TimelineDb,
  scope: TimelineScope,
  options: TimelineListOptions = {},
  sources: TimelineSource[] = TIMELINE_SOURCES,
): Promise<TimelinePageDTO> {
  const limit = clampLimit(options.limit)
  const cursorDate = options.cursor ? new Date(options.cursor.t) : undefined
  const sourceQuery: SourceQuery = {
    from: options.from,
    until: olderOf(options.to, cursorDate),
    limit: Math.min(limit * 3 + 1, 300),
    categories: options.categories,
  }
  const lists = await runSources(db, scope, sourceQuery, sources)
  const merged = mergeEntries(lists, {
    limit,
    cursor: options.cursor,
    categories: options.categories,
    actor: options.actor,
  })
  const names = await actorNames(db, merged.entries)
  return {
    items: merged.entries.map((e) => toDTO(e, names)),
    nextCursor: merged.nextCursor ? encodeCursor(merged.nextCursor) : null,
  }
}
