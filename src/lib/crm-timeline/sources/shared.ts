import type { PrismaClient } from '@prisma/client'
import type {
  TimelineCategory,
  TimelineEntityType,
  TimelineEntry,
  TimelineScope,
} from '../types'

export type TimelineDb = PrismaClient

/** What a source gets: the page window, already merged with the cursor. */
export interface SourceQuery {
  /** Inclusive lower bound. */
  from?: Date
  /** Inclusive upper bound (the `to` filter or the cursor, whichever is older). */
  until?: Date
  limit: number
  categories?: TimelineCategory[]
}

/**
 * One source table (or group of related ones) mapped to timeline entries. A
 * new source is one object in `registry.ts`; nothing else changes.
 */
export interface TimelineSource {
  id: string
  entities: readonly TimelineEntityType[]
  categories: readonly TimelineCategory[]
  fetch(
    db: TimelineDb,
    scope: TimelineScope,
    query: SourceQuery,
  ): Promise<TimelineEntry[]>
}

/** Prisma `DateTime` filter of the window, or undefined when unbounded. */
export function windowFilter(
  q: SourceQuery,
): { gte?: Date; lte?: Date } | undefined {
  if (!q.from && !q.until) return undefined
  return {
    ...(q.from ? { gte: q.from } : {}),
    ...(q.until ? { lte: q.until } : {}),
  }
}

export function inWindow(
  date: Date | null | undefined,
  q: SourceQuery,
): date is Date {
  if (!date) return false
  if (q.from && date < q.from) return false
  if (q.until && date > q.until) return false
  return true
}

/** `{ OR: [{ col: window }, ...] }` for rows whose entries live in several columns. */
export function anyColumnIn(columns: string[], q: SourceQuery) {
  const window = windowFilter(q)
  return {
    OR: columns.map((column) => ({
      [column]: window ?? { not: null },
    })) as never[],
  }
}

type EntryInit = Pick<
  TimelineEntry,
  'category' | 'action' | 'summary' | 'occurredAt'
> &
  Partial<Omit<TimelineEntry, 'id' | 'sourceId'>>

export function entry(
  sourceId: string,
  rowId: string,
  init: EntryInit,
): TimelineEntry {
  return {
    actorId: null,
    actorLabel: null,
    origin: 'SYSTEM',
    source: null,
    before: null,
    after: null,
    ...init,
    id: `${sourceId}:${rowId}`,
    sourceId,
  }
}

export function uniq<T>(values: (T | null | undefined)[]): T[] {
  return [...new Set(values.filter((v): v is T => v != null))]
}

export const hasAny = (values: readonly unknown[]) => values.length > 0

export function clip(
  text: string | null | undefined,
  max = 160,
): string | null {
  if (!text) return null
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

export function digits(value: string): string {
  return value.replace(/\D/g, '')
}
