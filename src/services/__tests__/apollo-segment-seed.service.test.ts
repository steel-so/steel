import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { APOLLO_SEGMENT_SEEDS } from '@/src/lib/integrations/apollo-seed-segments'
import { normalizeCatalogTerm } from '@/src/lib/integrations/apollo-catalog'
import { ok } from '@/src/lib/result'

vi.mock('@/src/repositories/apollo-segment.repository')
vi.mock('@/src/repositories/apollo-keyword.repository')

import { ApolloKeywordRepository } from '@/src/repositories/apollo-keyword.repository'
import { ApolloSegmentRepository } from '@/src/repositories/apollo-segment.repository'
import { ApolloSegmentSeedService } from '../apollo-segment-seed.service'

const segments = vi.mocked(ApolloSegmentRepository)
const keywords = vi.mocked(ApolloKeywordRepository)

beforeEach(() => {
  vi.resetAllMocks()
  segments.createIfMissing.mockImplementation(async (data) =>
    ok({ id: `id-${data.slug}`, ...data } as never),
  )
  keywords.addMany.mockResolvedValue(ok(3))
})

describe('seed data', () => {
  it('has the 15 candidate segments with unique slugs', () => {
    expect(APOLLO_SEGMENT_SEEDS).toHaveLength(15)
    const slugs = APOLLO_SEGMENT_SEEDS.map((s) => s.slug)
    expect(new Set(slugs).size).toBe(15)
    expect(slugs).toEqual(
      expect.arrayContaining(['saude', 'telecom', 'juridico', 'agro']),
    )
  })

  it('keeps the member list for Saúde, in English and without duplicates', () => {
    const saude = APOLLO_SEGMENT_SEEDS.find((s) => s.slug === 'saude')
    const normalized = saude?.keywords.map(normalizeCatalogTerm)
    expect(saude?.keywords).toContain('hospitals & health care')
    expect(saude?.keywords).toContain('physiotherapy')
    expect(new Set(normalized).size).toBe(normalized?.length)
    expect(saude?.synonyms).toEqual(
      expect.arrayContaining(['saude', 'hospital', 'clinica']),
    )
  })
})

describe('ApolloSegmentSeedService.seed', () => {
  it('creates every segment INACTIVE with SEED keywords', async () => {
    const summary = expectOk(await ApolloSegmentSeedService.seed())
    expect(summary).toEqual({ segments: 15, keywordsCreated: 45 })
    for (const call of segments.createIfMissing.mock.calls) {
      expect(call[0].active).toBe(false)
    }
    expect(keywords.addMany).toHaveBeenCalledWith(
      expect.arrayContaining(['hospitals & health care']),
      'SEED',
      'id-saude',
    )
  })

  it('never overwrites: it only uses create-if-missing and add-many', async () => {
    await ApolloSegmentSeedService.seed()
    expect(segments.update).not.toHaveBeenCalled()
    expect(keywords.update).not.toHaveBeenCalled()
    // a DISABLED keyword is never recounted or re-enabled by the seed
    expect(keywords.recordCount).not.toHaveBeenCalled()
  })

  it('reports zero new keywords on a second run', async () => {
    keywords.addMany.mockResolvedValue(ok(0))
    const summary = expectOk(await ApolloSegmentSeedService.seed())
    expect(summary.keywordsCreated).toBe(0)
  })
})
