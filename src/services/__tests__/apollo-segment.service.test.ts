import type { ApolloKeyword, ApolloSegment } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ok } from '@/src/lib/result'

vi.mock('@/src/repositories/apollo-segment.repository')
vi.mock('@/src/repositories/apollo-keyword.repository')

import { ApolloKeywordRepository } from '@/src/repositories/apollo-keyword.repository'
import { ApolloSegmentRepository } from '@/src/repositories/apollo-segment.repository'
import { ApolloSegmentService } from '../apollo-segment.service'

const NOW = new Date('2026-12-16T12:00:00Z')
const segment = (over: Partial<ApolloSegment>): ApolloSegment => ({
  id: 's1',
  slug: 'saude',
  name: 'Saúde',
  synonyms: ['hospital', 'clínica', 'médico'],
  naicsCodes: ['622'],
  sicCodes: ['8062'],
  active: true,
  createdAt: NOW,
  updatedAt: NOW,
  ...over,
})
const keyword = (
  term: string,
  status: ApolloKeyword['status'] = 'ACTIVE',
): ApolloKeyword => ({
  id: term,
  term,
  normalizedTerm: term,
  segmentId: 's1',
  origin: 'SEED',
  lastCount: 1,
  lastCountAt: NOW,
  status,
  createdAt: NOW,
  updatedAt: NOW,
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(ApolloSegmentRepository.list).mockResolvedValue(
    ok([
      segment({}),
      segment({
        id: 's2',
        slug: 'educacao',
        name: 'Educação',
        synonyms: ['escola', 'universidade'],
        naicsCodes: ['611'],
        sicCodes: [],
      }),
    ]),
  )
  vi.mocked(ApolloKeywordRepository.list).mockImplementation(async (f) =>
    ok(
      f.segmentId === 's1'
        ? [
            keyword('hospital'),
            keyword('dead term', 'INACTIVE'),
            keyword('locked term', 'DISABLED'),
          ]
        : [keyword('school')],
    ),
  )
})

describe('ApolloSegmentService.resolve', () => {
  it.each(['saúde', 'saude', 'SAÚDE', 'hospital', 'clinica', 'Médico'])(
    '"%s" falls into Saúde',
    async (text) => {
      const resolved = expectOk(await ApolloSegmentService.resolve(text))
      expect(resolved.segments).toEqual([{ slug: 'saude', name: 'Saúde' }])
      expect(resolved.keywords).toEqual(['hospital'])
      expect(resolved.naicsCodes).toEqual(['622'])
      expect(resolved.sicCodes).toEqual(['8062'])
    },
  )

  it.each([
    'dentista',
    'dentistas',
    'Odontologia',
    'clínica odontológica',
    'fisioterapeuta',
  ])('maps the health profession "%s" to Saúde', async (text) => {
    const resolved = expectOk(await ApolloSegmentService.resolve(text))
    expect(resolved.segments).toEqual([{ slug: 'saude', name: 'Saúde' }])
  })

  it('suggests only ACTIVE keywords, never PENDING, INACTIVE or DISABLED', async () => {
    vi.mocked(ApolloKeywordRepository.list).mockResolvedValue(
      ok([
        keyword('validated', 'ACTIVE'),
        keyword('never counted', 'PENDING'),
        keyword('zero count', 'INACTIVE'),
        keyword('admin off', 'DISABLED'),
      ]),
    )
    const resolved = expectOk(await ApolloSegmentService.resolve('saude'))
    expect(resolved.keywords).toEqual(['validated'])
    expect(ApolloKeywordRepository.list).toHaveBeenCalledWith({
      segmentId: 's1',
      status: 'ACTIVE',
    })
  })

  it('tolerates a typo ("saudee", "hospitall")', async () => {
    for (const text of ['saudee', 'hospitall']) {
      const resolved = expectOk(await ApolloSegmentService.resolve(text))
      expect(resolved.segments.map((s) => s.slug)).toEqual(['saude'])
    }
  })

  it('does not match unrelated text or an empty one', async () => {
    for (const text of ['  ', 'xyzzy', 'sa']) {
      const resolved = expectOk(await ApolloSegmentService.resolve(text))
      expect(resolved).toEqual({
        keywords: [],
        naicsCodes: [],
        sicCodes: [],
        segments: [],
      })
    }
  })

  it('asks the repository only for active segments', async () => {
    await ApolloSegmentService.resolve('saude')
    expect(ApolloSegmentRepository.list).toHaveBeenCalledWith(true)
  })

  it('lists active segments as name and slug, capped by the limit', async () => {
    vi.mocked(ApolloSegmentRepository.list).mockResolvedValue(
      ok([
        segment({}),
        segment({ id: 's2', slug: 'educacao', name: 'Educação' }),
        segment({ id: 's3', slug: 'varejo', name: 'Varejo' }),
      ]),
    )

    expect(expectOk(await ApolloSegmentService.listActive(2))).toEqual([
      { slug: 'saude', name: 'Saúde' },
      { slug: 'educacao', name: 'Educação' },
    ])
    expect(ApolloSegmentRepository.list).toHaveBeenCalledWith(true)
  })

  it('resolves other segments by their own words', async () => {
    const resolved = expectOk(await ApolloSegmentService.resolve('escola'))
    expect(resolved.segments.map((s) => s.slug)).toEqual(['educacao'])
    expect(resolved.keywords).toEqual(['school'])
  })
})
