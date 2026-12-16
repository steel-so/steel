import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeUser } from '@/src/__tests__/factories/user.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { notFound } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/user.repository')
vi.mock('@/src/repositories/apollo-segment.repository')
vi.mock('@/src/repositories/apollo-keyword.repository')
vi.mock('../apollo-segment-seed.service')
vi.mock('@/src/lib/admin-audit', () => ({
  recordAdminAction: vi.fn().mockResolvedValue(undefined),
}))

import { recordAdminAction } from '@/src/lib/admin-audit'
import { ApolloKeywordRepository } from '@/src/repositories/apollo-keyword.repository'
import { ApolloSegmentRepository } from '@/src/repositories/apollo-segment.repository'
import { UserRepository } from '@/src/repositories/user.repository'
import { AdminApolloCatalogService } from '../admin-apollo-catalog.service'
import { ApolloSegmentSeedService } from '../apollo-segment-seed.service'

const segments = vi.mocked(ApolloSegmentRepository)
const keywords = vi.mocked(ApolloKeywordRepository)
const admin = createFakeUser({
  isPlatformAdmin: true,
  email: 'admin@stratustelecom.com.br',
})
const regular = createFakeUser({ email: 'user@example.com' })

const now = new Date('2026-12-16T12:00:00Z')
const segment = {
  id: 's1',
  slug: 'saude',
  name: 'Saúde',
  synonyms: ['saude'],
  naicsCodes: ['62'],
  sicCodes: ['8062'],
  active: false,
  createdAt: now,
  updatedAt: now,
  keywordCount: 10,
  activeKeywordCount: 4,
}
const keyword = {
  id: 'k1',
  term: 'Hospital',
  normalizedTerm: 'hospital',
  segmentId: 's1',
  origin: 'SEED' as const,
  lastCount: 59700000,
  lastCountAt: now,
  status: 'ACTIVE' as const,
  createdAt: now,
  updatedAt: now,
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(UserRepository.findById).mockResolvedValue(ok(admin))
})

describe('deny by default', () => {
  beforeEach(() => {
    vi.mocked(UserRepository.findById).mockResolvedValue(ok(regular))
  })

  it('refuses every operation to a non platform admin', async () => {
    const calls = [
      await AdminApolloCatalogService.listSegments('u1'),
      await AdminApolloCatalogService.updateSegment('u1', 's1', {
        active: true,
      }),
      await AdminApolloCatalogService.listKeywords('u1', 's1'),
      await AdminApolloCatalogService.updateKeyword('u1', 'k1', {
        status: 'DISABLED',
      }),
      await AdminApolloCatalogService.seed('u1'),
    ]
    for (const result of calls) expectErr(result, 'FORBIDDEN')
    expect(segments.listWithCounts).not.toHaveBeenCalled()
    expect(segments.update).not.toHaveBeenCalled()
    expect(keywords.list).not.toHaveBeenCalled()
    expect(keywords.update).not.toHaveBeenCalled()
    expect(ApolloSegmentSeedService.seed).not.toHaveBeenCalled()
  })
})

describe('AdminApolloCatalogService', () => {
  it('lists the segments with the keyword counts', async () => {
    segments.listWithCounts.mockResolvedValue(ok([segment] as never))
    const value = expectOk(await AdminApolloCatalogService.listSegments('a1'))
    expect(value[0]).toMatchObject({
      slug: 'saude',
      active: false,
      keywordCount: 10,
      activeKeywordCount: 4,
      updatedAt: now.toISOString(),
    })
  })

  it('activates a segment and records the admin action', async () => {
    segments.findById.mockResolvedValue(ok(segment as never))
    segments.update.mockResolvedValue(ok(segment as never))
    segments.listWithCounts.mockResolvedValue(
      ok([{ ...segment, active: true }] as never),
    )
    const value = expectOk(
      await AdminApolloCatalogService.updateSegment('a1', 's1', {
        active: true,
      }),
    )
    expect(segments.update).toHaveBeenCalledWith('s1', { active: true })
    expect(value.active).toBe(true)
    expect(recordAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'apollo_segment.update',
        targetLabel: 'saude',
      }),
    )
  })

  it('answers not found for an unknown segment', async () => {
    segments.findById.mockResolvedValue(ok(null))
    expectErr(
      await AdminApolloCatalogService.updateSegment('a1', 'x', {
        active: true,
      }),
      'RESOURCE_NOT_FOUND',
    )
    expect(segments.update).not.toHaveBeenCalled()
  })

  it('lists the keywords of a segment with their last count', async () => {
    keywords.list.mockResolvedValue(ok([keyword] as never))
    const value = expectOk(
      await AdminApolloCatalogService.listKeywords('a1', 's1'),
    )
    expect(keywords.list).toHaveBeenCalledWith({ segmentId: 's1' })
    expect(value[0]).toMatchObject({
      term: 'Hospital',
      lastCount: 59700000,
      status: 'ACTIVE',
    })
  })

  it('switches a keyword off', async () => {
    keywords.findById.mockResolvedValue(ok(keyword as never))
    keywords.update.mockResolvedValue(
      ok({ ...keyword, status: 'DISABLED' } as never),
    )
    const value = expectOk(
      await AdminApolloCatalogService.updateKeyword('a1', 'k1', {
        status: 'DISABLED',
      }),
    )
    expect(keywords.update).toHaveBeenCalledWith('k1', { status: 'DISABLED' })
    expect(value.status).toBe('DISABLED')
  })

  it('answers not found for an unknown keyword', async () => {
    keywords.findById.mockResolvedValue(ok(null))
    expectErr(
      await AdminApolloCatalogService.updateKeyword('a1', 'x', {
        status: 'ACTIVE',
      }),
      'RESOURCE_NOT_FOUND',
    )
  })
})

describe('AdminApolloCatalogService.seed', () => {
  it('runs the seed service and audits only the counts', async () => {
    vi.mocked(ApolloSegmentSeedService.seed).mockResolvedValue(
      ok({ segments: 15, keywordsCreated: 40 }),
    )
    const value = expectOk(await AdminApolloCatalogService.seed('a1'))
    expect(value).toEqual({ segments: 15, keywordsCreated: 40 })
    expect(recordAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'apollo_catalog.seed',
        meta: { segments: 15, keywordsCreated: 40 },
      }),
    )
  })

  it('does not audit when the seed fails', async () => {
    vi.mocked(ApolloSegmentSeedService.seed).mockResolvedValue(
      err(notFound('ApolloSegment')),
    )
    expectErr(await AdminApolloCatalogService.seed('a1'), 'RESOURCE_NOT_FOUND')
    expect(recordAdminAction).not.toHaveBeenCalled()
  })
})
