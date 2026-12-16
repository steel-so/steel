import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    apolloSegment: {
      upsert: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    apolloKeyword: {
      createMany: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
    },
    workspaceIntegration: { findMany: vi.fn() },
  },
}))

vi.mock('@/lib/axiom/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/lib/prisma', () => ({ prisma: prismaMock }))

import { ApolloKeywordRepository as Keywords } from '../apollo-keyword.repository'
import { ApolloSegmentRepository as Segments } from '../apollo-segment.repository'
import { WorkspaceIntegrationRepository } from '../workspace-integration.repository'

const boom = new Error('db down')
const input = {
  slug: 'saude',
  name: 'Saúde',
  synonyms: [],
  naicsCodes: [],
  sicCodes: [],
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('ApolloSegmentRepository (unit)', () => {
  it('createIfMissing upserts without touching an existing row', async () => {
    prismaMock.apolloSegment.upsert.mockResolvedValue({ id: 's1' })
    const result = await Segments.createIfMissing(input)
    expect(result.ok).toBe(true)
    expect(prismaMock.apolloSegment.upsert).toHaveBeenCalledWith({
      where: { slug: 'saude' },
      create: input,
      update: {},
    })
  })

  it('list filters by active only when asked', async () => {
    prismaMock.apolloSegment.findMany.mockResolvedValue([])
    await Segments.list()
    await Segments.list(true)
    expect(prismaMock.apolloSegment.findMany.mock.calls[0][0].where).toBe(
      undefined,
    )
    expect(prismaMock.apolloSegment.findMany.mock.calls[1][0].where).toEqual({
      active: true,
    })
  })

  it('listWithCounts counts all and ACTIVE keywords', async () => {
    prismaMock.apolloSegment.findMany.mockResolvedValue([
      {
        id: 's1',
        name: 'A',
        keywords: [{ status: 'ACTIVE' }, { status: 'PENDING' }],
      },
    ])
    const result = await Segments.listWithCounts()
    if (!result.ok) throw new Error('expected ok')
    expect(result.value[0]).toMatchObject({
      keywordCount: 2,
      activeKeywordCount: 1,
    })
    expect(result.value[0]).not.toHaveProperty('keywords')
  })

  it('findById and update pass through', async () => {
    prismaMock.apolloSegment.findUnique.mockResolvedValue({ id: 's1' })
    prismaMock.apolloSegment.update.mockResolvedValue({ id: 's1', name: 'B' })
    expect((await Segments.findById('s1')).ok).toBe(true)
    expect((await Segments.update('s1', { name: 'B' })).ok).toBe(true)
    expect(prismaMock.apolloSegment.update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: { name: 'B' },
    })
  })

  it('maps every database failure to an error result', async () => {
    for (const fn of Object.values(prismaMock.apolloSegment)) {
      fn.mockRejectedValue(boom)
    }
    const results = [
      await Segments.createIfMissing(input),
      await Segments.list(),
      await Segments.listWithCounts(),
      await Segments.findById('s1'),
      await Segments.update('s1', { name: 'B' }),
    ]
    expect(results.every((r) => !r.ok)).toBe(true)
  })
})

describe('ApolloKeywordRepository (unit)', () => {
  it('addMany skips the database when there is nothing to add', async () => {
    const result = await Keywords.addMany([], 'SEED')
    expect(result).toEqual({ ok: true, value: 0 })
    expect(prismaMock.apolloKeyword.createMany).not.toHaveBeenCalled()
  })

  it('addMany inserts the unique terms with origin and segment', async () => {
    prismaMock.apolloKeyword.createMany.mockResolvedValue({ count: 1 })
    const result = await Keywords.addMany(
      ['Hospital', 'hospital '],
      'SEED',
      's1',
    )
    expect(result).toEqual({ ok: true, value: 1 })
    const arg = prismaMock.apolloKeyword.createMany.mock.calls[0][0]
    expect(arg.skipDuplicates).toBe(true)
    expect(arg.data).toHaveLength(1)
    expect(arg.data[0]).toMatchObject({ origin: 'SEED', segmentId: 's1' })
  })

  it('addMany leaves the segment empty when none is given', async () => {
    prismaMock.apolloKeyword.createMany.mockResolvedValue({ count: 1 })
    await Keywords.addMany(['Clinica'], 'HARVEST')
    expect(
      prismaMock.apolloKeyword.createMany.mock.calls[0][0].data[0].segmentId,
    ).toBeNull()
  })

  it('finds by id and by normalized terms', async () => {
    prismaMock.apolloKeyword.findUnique.mockResolvedValue({ id: 'k1' })
    prismaMock.apolloKeyword.findMany.mockResolvedValue([])
    expect((await Keywords.findById('k1')).ok).toBe(true)
    expect((await Keywords.findByNormalized(['a'])).ok).toBe(true)
    expect(prismaMock.apolloKeyword.findMany).toHaveBeenCalledWith({
      where: { normalizedTerm: { in: ['a'] } },
    })
  })

  it('list applies the filters and the limit', async () => {
    prismaMock.apolloKeyword.findMany.mockResolvedValue([])
    await Keywords.list({ segmentId: 's1', status: 'ACTIVE', limit: 5 })
    const arg = prismaMock.apolloKeyword.findMany.mock.calls[0][0]
    expect(arg.where).toEqual({
      segmentId: 's1',
      status: 'ACTIVE',
      origin: undefined,
    })
    expect(arg.take).toBe(5)
  })

  it('listForValidation never returns DISABLED keywords', async () => {
    prismaMock.apolloKeyword.findMany.mockResolvedValue([])
    const stale = new Date('2026-01-01T00:00:00Z')
    await Keywords.listForValidation(40, stale)
    const arg = prismaMock.apolloKeyword.findMany.mock.calls[0][0]
    expect(arg.where.status).toEqual({ not: 'DISABLED' })
    expect(arg.where.normalizedTerm.notIn).toEqual(
      expect.arrayContaining(['services', 'b2c', 'healthcare']),
    )
    expect(arg.where.OR).toEqual([
      { lastCountAt: null },
      { lastCountAt: { lt: stale } },
    ])
    expect(arg.take).toBe(40)
  })

  it('recordCount sets ACTIVE or INACTIVE and skips DISABLED rows', async () => {
    prismaMock.apolloKeyword.findUniqueOrThrow.mockResolvedValue({ id: 'k1' })
    const at = new Date('2026-12-16T00:00:00Z')
    await Keywords.recordCount('k1', 3, at)
    await Keywords.recordCount('k1', 0, at)
    const [first, second] = prismaMock.apolloKeyword.updateMany.mock.calls
    expect(first[0].where).toEqual({ id: 'k1', status: { not: 'DISABLED' } })
    expect(first[0].data).toEqual({
      lastCount: 3,
      lastCountAt: at,
      status: 'ACTIVE',
    })
    expect(second[0].data.status).toBe('INACTIVE')
  })

  it('inactivateLowSpecificity skips DISABLED and never activates', async () => {
    prismaMock.apolloKeyword.updateMany.mockResolvedValue({ count: 4 })
    const result = await Keywords.inactivateLowSpecificity()
    expect(result).toEqual({ ok: true, value: 4 })
    const arg = prismaMock.apolloKeyword.updateMany.mock.calls[0][0]
    expect(arg.where.normalizedTerm.in).toContain('services')
    expect(arg.where.status).toEqual({ notIn: ['DISABLED', 'INACTIVE'] })
    expect(arg.data).toEqual({ status: 'INACTIVE' })
  })

  it('update passes the admin change through', async () => {
    prismaMock.apolloKeyword.update.mockResolvedValue({ id: 'k1' })
    expect((await Keywords.update('k1', { status: 'DISABLED' })).ok).toBe(true)
  })

  it('maps every database failure to an error result', async () => {
    for (const fn of Object.values(prismaMock.apolloKeyword)) {
      fn.mockRejectedValue(boom)
    }
    const results = [
      await Keywords.addMany(['Hospital'], 'SEED'),
      await Keywords.findById('k1'),
      await Keywords.findByNormalized(['a']),
      await Keywords.list({}),
      await Keywords.listForValidation(1, new Date()),
      await Keywords.recordCount('k1', 1),
      await Keywords.inactivateLowSpecificity(),
      await Keywords.update('k1', { status: 'ACTIVE' }),
    ]
    expect(results.every((r) => !r.ok)).toBe(true)
  })
})

describe('WorkspaceIntegrationRepository.listValidByKind (unit)', () => {
  it('lists live, ACTIVE integrations of active workspaces by id', async () => {
    prismaMock.workspaceIntegration.findMany.mockResolvedValue([])
    const result = await WorkspaceIntegrationRepository.listValidByKind(
      'APOLLO',
    )
    expect(result.ok).toBe(true)
    const arg = prismaMock.workspaceIntegration.findMany.mock.calls[0][0]
    expect(arg.where).toMatchObject({
      kind: 'APOLLO',
      status: 'ACTIVE',
      workspace: { status: 'ACTIVE' },
      deletedAt: null,
    })
    expect(arg.orderBy).toEqual({ id: 'asc' })
  })
})
