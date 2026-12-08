import { describe, expect, it } from 'vitest'
import {
  decodeCursor,
  encodeCursor,
  mergeEntries,
} from '@/src/lib/crm-timeline/merge'
import type { TimelineEntry } from '@/src/lib/crm-timeline/types'

function make(
  id: string,
  at: string,
  over: Partial<TimelineEntry> = {},
): TimelineEntry {
  return {
    id,
    sourceId: id.split(':')[0],
    category: 'PROFILE_CHANGE',
    action: 'x',
    summary: id,
    occurredAt: new Date(at),
    actorId: null,
    actorLabel: null,
    origin: 'SYSTEM',
    source: null,
    before: null,
    after: null,
    ...over,
  }
}

describe('mergeEntries', () => {
  it('merges sources newest first, breaking ties by id', () => {
    const { entries } = mergeEntries(
      [
        [
          make('a:1', '2026-12-01T10:00:00Z'),
          make('a:2', '2026-12-03T10:00:00Z'),
        ],
        [
          make('b:1', '2026-12-02T10:00:00Z'),
          make('b:2', '2026-12-03T10:00:00Z'),
        ],
      ],
      { limit: 10 },
    )
    expect(entries.map((e) => e.id)).toEqual(['b:2', 'a:2', 'b:1', 'a:1'])
  })

  it('paginates with a keyset cursor without gaps or repeats', () => {
    const all = Array.from({ length: 7 }, (_, i) =>
      make(`s:${i}`, `2026-12-0${i + 1}T10:00:00Z`),
    )
    const seen: string[] = []
    let cursor = null as ReturnType<typeof decodeCursor>
    for (let guard = 0; guard < 5; guard++) {
      const page = mergeEntries([all], { limit: 3, cursor })
      seen.push(...page.entries.map((e) => e.id))
      if (!page.nextCursor) break
      cursor = decodeCursor(encodeCursor(page.nextCursor))
    }
    expect(seen).toEqual(['s:6', 's:5', 's:4', 's:3', 's:2', 's:1', 's:0'])
  })

  it('paginates across entries sharing the same instant', () => {
    const same = ['a', 'b', 'c', 'd'].map((k) =>
      make(`s:${k}`, '2026-12-01T10:00:00Z'),
    )
    const first = mergeEntries([same], { limit: 2 })
    const second = mergeEntries([same], { limit: 2, cursor: first.nextCursor })
    expect([...first.entries, ...second.entries].map((e) => e.id)).toEqual([
      's:d',
      's:c',
      's:b',
      's:a',
    ])
    expect(second.nextCursor).toBeNull()
  })

  it('collapses the same fact from two sources, keeping the event table', () => {
    const fromTable = make('mailing-list:m1', '2026-12-01T10:00:00Z', {
      dedupeKey: 'LIST_ADDED:m1',
    })
    const recorded = make('event:e1', '2026-12-01T10:00:01Z', {
      sourceId: 'event',
      dedupeKey: 'LIST_ADDED:m1',
      actorId: 'u1',
    })
    const { entries } = mergeEntries([[fromTable], [recorded]], { limit: 10 })
    expect(entries).toHaveLength(1)
    expect(entries[0].id).toBe('event:e1')
    const reversed = mergeEntries([[recorded], [fromTable]], { limit: 10 })
    expect(reversed.entries.map((e) => e.id)).toEqual(['event:e1'])
  })

  it('filters by category and by actor', () => {
    const list = [
      make('a:1', '2026-12-01T10:00:00Z', {
        category: 'CAPTURE',
        actorId: 'u1',
        origin: 'USER',
      }),
      make('a:2', '2026-12-02T10:00:00Z', {
        category: 'CONVERSATION',
        origin: 'AUTOMATION',
      }),
      make('a:3', '2026-12-03T10:00:00Z', {
        category: 'CONVERSATION',
        actorId: 'u1',
        origin: 'USER',
      }),
    ]
    expect(
      mergeEntries([list], {
        limit: 10,
        categories: ['CONVERSATION'],
      }).entries.map((e) => e.id),
    ).toEqual(['a:3', 'a:2'])
    expect(
      mergeEntries([list], { limit: 10, actor: 'u1' }).entries.map((e) => e.id),
    ).toEqual(['a:3', 'a:1'])
    expect(
      mergeEntries([list], { limit: 10, actor: 'automation' }).entries.map(
        (e) => e.id,
      ),
    ).toEqual(['a:2'])
  })
})

describe('cursor', () => {
  it('round-trips and ignores garbage', () => {
    const cursor = { t: '2026-12-01T10:00:00.000Z', i: 'a:1' }
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor)
    expect(decodeCursor('not-a-cursor')).toBeNull()
    expect(decodeCursor(null)).toBeNull()
  })
})
