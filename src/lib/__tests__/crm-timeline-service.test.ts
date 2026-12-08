import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

const { prismaMock, assertModuleMember, resolveScope } = vi.hoisted(() => ({
  prismaMock: {
    crmTimelineEvent: { createMany: vi.fn(), updateMany: vi.fn() },
    user: { findMany: vi.fn() },
  },
  assertModuleMember: vi.fn(),
  resolveScope: vi.fn(),
}))

vi.mock('@/src/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/src/services/authz', () => ({ assertModuleMember }))
vi.mock('@/src/lib/crm-timeline/scope', () => ({ resolveScope }))
vi.mock('@/src/lib/crm-timeline/registry', () => ({ TIMELINE_SOURCES: [] }))

import { forbidden } from '@/src/errors'
import { runWithTimelineContext } from '@/src/lib/crm-timeline/context'
import { encodeCursor } from '@/src/lib/crm-timeline/merge'
import { CrmTimelineService, timelineCsv } from '@/src/lib/crm-timeline/service'
import type { TimelineSource } from '@/src/lib/crm-timeline/sources/shared'
import { buildTimelinePage } from '@/src/lib/crm-timeline/timeline'
import type { TimelineScope } from '@/src/lib/crm-timeline/types'
import { err, ok } from '@/src/lib/result'

const scope: TimelineScope = {
  workspaceId: 'w1',
  entityType: 'LEAD',
  entityId: 'l1',
  leadIds: ['l1'],
  personIds: [],
  companyIds: [],
  opportunityIds: [],
  emails: [],
  waIds: [],
}

const source = (
  id: string,
  categories: TimelineSource['categories'],
  rows: { rowId: string; at: string; actorId?: string; label?: string }[],
): TimelineSource => ({
  id,
  entities: ['LEAD'],
  categories,
  fetch: vi.fn(async () =>
    rows.map((r) => ({
      id: `${id}:${r.rowId}`,
      sourceId: id,
      category: categories[0],
      action: 'x',
      summary: `${id} ${r.rowId}`,
      occurredAt: new Date(r.at),
      actorId: r.actorId ?? null,
      actorLabel: r.label ?? null,
      origin: r.actorId ? ('USER' as const) : ('AUTOMATION' as const),
      source: 'form:f1',
      before: { jobTitle: 'A' },
      after: { jobTitle: 'B', cnpj: '12345678000190' },
    })),
  ),
})

beforeEach(() => {
  vi.clearAllMocks()
  assertModuleMember.mockResolvedValue(ok({}))
  resolveScope.mockResolvedValue(scope)
  prismaMock.user.findMany.mockResolvedValue([{ id: 'u1', name: 'Maria' }])
})

describe('buildTimelinePage', () => {
  it('merges sources, resolves actor names, builds the readable diff and masks secrets', async () => {
    const page = await buildTimelinePage(prismaMock as never, scope, {}, [
      source(
        'a',
        ['CAPTURE'],
        [{ rowId: '1', at: '2026-12-01T15:30:00Z', actorId: 'u1' }],
      ),
      source(
        'b',
        ['CONVERSATION'],
        [{ rowId: '1', at: '2026-12-02T10:00:00Z' }],
      ),
    ])
    expect(page.items.map((i) => i.id)).toEqual(['b:1', 'a:1'])
    expect(page.items[1].actor).toEqual({
      id: 'u1',
      label: 'Maria',
      origin: 'USER',
    })
    expect(page.items[0].actor.label).toBe('Automação')
    expect(page.items[0].channel).toBe('Formulário')
    expect(page.items[1].diff).toEqual([
      { label: 'Cargo', before: 'A', after: 'B' },
      { label: 'CNPJ', before: '—', after: '••••••0190' },
    ])
    expect(page.nextCursor).toBeNull()
  })

  it('skips sources outside the requested categories and survives a failing one', async () => {
    const skipped = source('skip', ['CAPTURE'], [])
    const broken: TimelineSource = {
      id: 'broken',
      entities: ['LEAD'],
      categories: ['CONVERSATION'],
      fetch: vi.fn(async () => {
        throw new Error('boom')
      }),
    }
    const ok1 = source(
      'ok',
      ['CONVERSATION'],
      [{ rowId: '1', at: '2026-12-01T10:00:00Z' }],
    )
    const page = await buildTimelinePage(
      prismaMock as never,
      scope,
      { categories: ['CONVERSATION'] },
      [skipped, broken, ok1],
    )
    expect(skipped.fetch).not.toHaveBeenCalled()
    expect(page.items.map((i) => i.id)).toEqual(['ok:1'])
  })

  it('paginates and passes the window to the sources', async () => {
    const rows = Array.from({ length: 5 }, (_, i) => ({
      rowId: String(i),
      at: `2026-12-0${i + 1}T10:00:00Z`,
    }))
    const src = source('s', ['CAPTURE'], rows)
    const first = await buildTimelinePage(
      prismaMock as never,
      scope,
      { limit: 2 },
      [src],
    )
    expect(first.items.map((i) => i.id)).toEqual(['s:4', 's:3'])
    expect(first.nextCursor).not.toBeNull()
    const second = await buildTimelinePage(
      prismaMock as never,
      scope,
      {
        limit: 2,
        cursor: JSON.parse(
          Buffer.from(first.nextCursor as string, 'base64url').toString(),
        ),
        to: new Date('2026-12-31T00:00:00Z'),
      },
      [src],
    )
    expect(second.items.map((i) => i.id)).toEqual(['s:2', 's:1'])
    const query = (src.fetch as ReturnType<typeof vi.fn>).mock.calls[1][2]
    expect(query.until).toEqual(new Date('2026-12-04T10:00:00.000Z'))
  })
})

describe('CrmTimelineService.list', () => {
  it('requires module access to the record (403)', async () => {
    assertModuleMember.mockResolvedValue(err(forbidden()))
    const result = await CrmTimelineService.list('u1', 'w1', {
      type: 'LEAD',
      id: 'l1',
    })
    expect(result.ok).toBe(false)
    expect(assertModuleMember).toHaveBeenCalledWith('u1', 'w1', 'CRM', {
      resource: 'leads',
      action: 'VIEW',
    })
    expect(resolveScope).not.toHaveBeenCalled()
  })

  it('uses the permission of the record kind', async () => {
    await CrmTimelineService.list('u1', 'w1', { type: 'OPPORTUNITY', id: 'o1' })
    expect(assertModuleMember).toHaveBeenLastCalledWith('u1', 'w1', 'CRM', {
      resource: 'opportunities',
      action: 'VIEW',
    })
    await CrmTimelineService.list('u1', 'w1', { type: 'COMPANY', id: 'c1' })
    expect(assertModuleMember).toHaveBeenLastCalledWith('u1', 'w1', 'CRM', {
      resource: 'companies',
      action: 'VIEW',
    })
  })

  it('answers not found for a record outside the workspace', async () => {
    resolveScope.mockResolvedValue(null)
    const result = await CrmTimelineService.list('u1', 'w1', {
      type: 'LEAD',
      id: 'x',
    })
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'RESOURCE_NOT_FOUND' },
    })
  })

  it('returns an empty page when there are no sources', async () => {
    const result = await CrmTimelineService.list(
      'u1',
      'w1',
      { type: 'LEAD', id: 'l1' },
      { cursor: encodeCursor({ t: '2026-12-01T00:00:00.000Z', i: 'x' }) },
    )
    expect(result).toEqual(ok({ items: [], nextCursor: null }))
  })
})

describe('CrmTimelineService.record', () => {
  it('stores an event idempotently with the actor of the context', async () => {
    await runWithTimelineContext(
      {
        origin: 'AUTOMATION',
        actorLabel: 'Automação X',
        source: 'workflow:w9',
      },
      () =>
        CrmTimelineService.record({
          workspaceId: 'w1',
          entity: { type: 'LEAD', id: 'l1' },
          category: 'AUTOMATION_REVERTED',
          action: 'automation.reverted',
          summary: 'Automação revertida',
          refType: 'WORKFLOW_RUN',
          refId: 'run1',
          related: [{ type: 'CAMPAIGN', id: 'c1' }],
        }),
    )
    const arg = prismaMock.crmTimelineEvent.createMany.mock.calls[0][0]
    expect(arg.skipDuplicates).toBe(true)
    expect(arg.data[0]).toMatchObject({
      entityType: 'LEAD',
      category: 'AUTOMATION_REVERTED',
      origin: 'AUTOMATION',
      actorLabel: 'Automação X',
      source: 'workflow:w9',
      refType: 'WORKFLOW_RUN',
      refId: 'run1',
    })
  })

  it('never throws', async () => {
    prismaMock.crmTimelineEvent.createMany.mockRejectedValue(new Error('db'))
    await expect(
      CrmTimelineService.record({
        workspaceId: 'w1',
        entity: { type: 'LEAD', id: 'l1' },
        category: 'CANCELLATION',
        action: 'x',
        summary: 'x',
      }),
    ).resolves.toBeUndefined()
  })
})

describe('CrmTimelineService.anonymize and CSV', () => {
  it('wipes what identifies the subject but keeps the rows', async () => {
    prismaMock.crmTimelineEvent.updateMany.mockResolvedValue({ count: 3 })
    const result = await CrmTimelineService.anonymize('w1', {
      type: 'PERSON',
      id: 'p1',
    })
    expect(result).toEqual(ok({ count: 3 }))
    const arg = prismaMock.crmTimelineEvent.updateMany.mock.calls[0][0]
    expect(arg.where).toMatchObject({
      entityType: 'PERSON',
      entityId: 'p1',
      anonymizedAt: null,
    })
    expect(arg.data).toMatchObject({ summary: null, actorLabel: 'Anonimizado' })
    expect(arg.data.anonymizedAt).toBeInstanceOf(Date)
  })

  it('exports a CSV with BOM, São Paulo time and the before/after columns', () => {
    const csv = timelineCsv([
      {
        id: 'a:1',
        category: 'PROFILE_CHANGE',
        action: 'field.updated',
        summary: 'Cargo: A → B',
        occurredAt: '2026-12-08T15:30:00.000Z',
        actor: { id: 'u1', label: 'Maria', origin: 'USER' },
        origin: 'USER',
        channel: 'Manual (interface)',
        source: 'ui',
        before: null,
        after: null,
        diff: [{ label: 'Cargo', before: 'A', after: 'B' }],
        snippet: null,
        link: null,
      },
    ])
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv).toContain('08/12/2026 12:30')
    expect(csv).toContain('Alteração cadastral')
    expect(csv).toContain('Cargo: A')
    expect(csv).toContain('Cargo: B')
  })
})
