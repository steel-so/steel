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

beforeEach(() => {
  vi.clearAllMocks()
})

describe('ApolloSegmentRepository (unit)', () => {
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
})

describe('ApolloKeywordRepository (unit)', () => {
  it('inactivateLowSpecificity skips DISABLED and never activates', async () => {
    prismaMock.apolloKeyword.updateMany.mockResolvedValue({ count: 4 })
    const result = await Keywords.inactivateLowSpecificity()
    expect(result).toEqual({ ok: true, value: 4 })
    const arg = prismaMock.apolloKeyword.updateMany.mock.calls[0][0]
    expect(arg.where.normalizedTerm.in).toContain('services')
    expect(arg.where.status).toEqual({ notIn: ['DISABLED', 'INACTIVE'] })
    expect(arg.data).toEqual({ status: 'INACTIVE' })
  })
})

describe('WorkspaceIntegrationRepository.listValidByKind (unit)', () => {
  it('lists live, ACTIVE integrations of active workspaces by id', async () => {
    prismaMock.workspaceIntegration.findMany.mockResolvedValue([])
    const result =
      await WorkspaceIntegrationRepository.listValidByKind('APOLLO')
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
