import type {
  TimelineCategory,
  TimelineCursor,
  TimelineEntry,
  TimelineOrigin,
} from './types'

const ORIGIN_FILTERS: Record<string, TimelineOrigin> = {
  automation: 'AUTOMATION',
  system: 'SYSTEM',
  ai: 'AI',
  api: 'API',
  import: 'IMPORT',
  webhook: 'WEBHOOK',
}

export function encodeCursor(cursor: TimelineCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url')
}

export function decodeCursor(raw: string | null | undefined): TimelineCursor | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'))
    if (
      typeof parsed?.t === 'string' &&
      typeof parsed?.i === 'string' &&
      !Number.isNaN(Date.parse(parsed.t))
    ) {
      return { t: parsed.t, i: parsed.i }
    }
  } catch {
    // Falls through: a malformed cursor starts from the top.
  }
  return null
}

/** Newest first; the id breaks ties so the order is total and stable. */
export function compareEntries(a: TimelineEntry, b: TimelineEntry): number {
  const delta = b.occurredAt.getTime() - a.occurredAt.getTime()
  if (delta !== 0) return delta
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0
}

function isAfterCursor(entry: TimelineEntry, cursor: TimelineCursor): boolean {
  const t = Date.parse(cursor.t)
  const time = entry.occurredAt.getTime()
  return time < t || (time === t && entry.id < cursor.i)
}

/**
 * The same fact seen by two sources (a list inclusion read from the member
 * row and recorded in the event table) collapses on `dedupeKey`; the event
 * table wins because it knows who did it.
 */
export function dedupeEntries(entries: TimelineEntry[]): TimelineEntry[] {
  const byKey = new Map<string, TimelineEntry>()
  const out: TimelineEntry[] = []
  for (const item of entries) {
    if (!item.dedupeKey) {
      out.push(item)
      continue
    }
    const seen = byKey.get(item.dedupeKey)
    if (!seen) {
      byKey.set(item.dedupeKey, item)
      out.push(item)
    } else if (item.sourceId === 'event' && seen.sourceId !== 'event') {
      out[out.indexOf(seen)] = item
      byKey.set(item.dedupeKey, item)
    }
  }
  return out
}

export function matchesActor(entry: TimelineEntry, actor: string): boolean {
  const origin = ORIGIN_FILTERS[actor.toLowerCase()]
  if (origin) return entry.origin === origin
  return entry.actorId === actor
}

export interface MergeOptions {
  limit: number
  cursor?: TimelineCursor | null
  categories?: readonly TimelineCategory[]
  actor?: string
}

export interface MergeResult {
  entries: TimelineEntry[]
  nextCursor: TimelineCursor | null
}

/** Keyset merge of every source's entries into one page. */
export function mergeEntries(
  lists: TimelineEntry[][],
  options: MergeOptions,
): MergeResult {
  let all = dedupeEntries(lists.flat())
  if (options.categories?.length) {
    const wanted = new Set(options.categories)
    all = all.filter((e) => wanted.has(e.category))
  }
  if (options.actor) {
    const actor = options.actor
    all = all.filter((e) => matchesActor(e, actor))
  }
  all.sort(compareEntries)
  const cursor = options.cursor
  if (cursor) all = all.filter((e) => isAfterCursor(e, cursor))
  const page = all.slice(0, options.limit)
  const last = page[page.length - 1]
  const hasMore = all.length > options.limit
  return {
    entries: page,
    nextCursor:
      hasMore && last
        ? { t: last.occurredAt.toISOString(), i: last.id }
        : null,
  }
}
