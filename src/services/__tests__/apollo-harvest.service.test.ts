import { beforeEach, describe, expect, it, vi } from 'vitest'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/repositories/apollo-keyword.repository')

import { logger } from '@/lib/axiom/logger'
import { databaseError } from '@/src/errors'
import { ApolloKeywordRepository } from '@/src/repositories/apollo-keyword.repository'
import {
  ApolloHarvestService,
  collectHarvestTerms,
} from '../apollo-harvest.service'

const repo = vi.mocked(ApolloKeywordRepository)

beforeEach(() => {
  vi.clearAllMocks()
  repo.addMany.mockResolvedValue(ok(2))
})

describe('collectHarvestTerms', () => {
  it('joins keywords and industries and drops empty or oversized terms', () => {
    expect(
      collectHarvestTerms([
        { organizationKeywords: ['a', ''], organizationIndustries: ['b'] },
        { organizationKeywords: ['x'.repeat(101)], organizationIndustries: [] },
      ]),
    ).toEqual(['a', 'b'])
  })
})

describe('collectHarvestTerms low specificity', () => {
  it('drops low-specificity terms and keeps the others', () => {
    expect(
      collectHarvestTerms([
        {
          organizationKeywords: ['Services', ' B2C ', 'hospital'],
          organizationIndustries: ['Health Care', 'hospitals & health care'],
        },
      ]),
    ).toEqual(['hospital', 'hospitals & health care'])
  })
})

describe('ApolloHarvestService.recordFromEnriched', () => {
  it('stores the terms as HARVEST in one call', async () => {
    await ApolloHarvestService.recordFromEnriched([
      { organizationKeywords: ['hospital'], organizationIndustries: [] },
    ])
    expect(repo.addMany).toHaveBeenCalledWith(['hospital'], 'HARVEST')
  })

  it('does nothing when no company carries terms', async () => {
    await ApolloHarvestService.recordFromEnriched([
      { organizationKeywords: [], organizationIndustries: [] },
    ])
    expect(repo.addMany).not.toHaveBeenCalled()
  })

  it('only logs when the catalog write fails', async () => {
    repo.addMany.mockResolvedValue(err(databaseError('x')))
    await ApolloHarvestService.recordFromEnriched([
      { organizationKeywords: ['a'], organizationIndustries: [] },
    ])
    expect(logger.warn).toHaveBeenCalledWith(
      'crm.apollo.harvest_failed',
      expect.anything(),
    )
  })
})
