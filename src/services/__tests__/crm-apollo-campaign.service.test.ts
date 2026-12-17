import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { forbidden } from '@/src/errors'
import { err, ok } from '@/src/lib/result'
import { ApolloCampaignPreviewSchema } from '@/src/schemas/crm-apollo-campaign.schema'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('../apollo-segment.service')
vi.mock('../crm-apollo.service', () => ({
  CrmApolloService: { search: vi.fn() },
}))

import { logger } from '@/lib/axiom/logger'
import { ApolloSegmentService } from '../apollo-segment.service'
import { CrmApolloCampaignService } from '../crm-apollo-campaign.service'
import { CrmApolloService } from '../crm-apollo.service'

const resolve = vi.mocked(ApolloSegmentService.resolve)
const search = vi.mocked(CrmApolloService.search)

const RATE = { minuteLeft: 1, hourLeft: 1, dayLeft: 1 }
const person = (n: number, alreadyImported = false) => ({
  id: `apollo_${n}`,
  name: `Ana Si***a ${n}`,
  title: 'Diretora',
  organizationName: 'Clínica Sorriso',
  hasEmail: true,
  directPhone: 'MAYBE' as const,
  alreadyImported,
})
const searchResult = (people = [person(1), person(2, true)], total = 340) => ({
  totalEntries: total,
  page: 1,
  perPage: 5,
  totalPages: 1,
  people,
  rateLimit: RATE,
})
const spec = (over: Record<string, unknown> = {}) =>
  ApolloCampaignPreviewSchema.parse({ segment: 'clinicas', ...over })

beforeEach(() => {
  vi.clearAllMocks()
  resolve.mockResolvedValue(
    ok({
      keywords: ['dental clinic', 'odontologia'],
      naicsCodes: ['621210'],
      sicCodes: ['8021'],
      segments: [{ slug: 'saude', name: 'Saúde' }],
    }),
  )
  search.mockResolvedValue(ok(searchResult()))
})

describe('CrmApolloCampaignService.preview', () => {
  it('searches with catalog keywords/codes plus city, size and title', async () => {
    const result = expectOk(
      await CrmApolloCampaignService.preview(
        'u1',
        'ws1',
        spec({
          cities: ['Curitiba, Brazil'],
          employeeRanges: ['11,50'],
          titles: ['Diretor'],
        }),
      ),
    )

    expect(search).toHaveBeenCalledWith('u1', 'ws1', {
      filters: expect.objectContaining({
        keywords: 'dental clinic, odontologia',
        organizationNaicsCodes: ['621210'],
        organizationSicCodes: ['8021'],
        organizationLocations: ['Curitiba, Brazil'],
        employeeRanges: ['11,50'],
        personTitles: ['Diretor'],
      }),
      page: 1,
      perPage: 5,
    })
    expect(result.totalEntries).toBe(340)
    expect(result.creditsSpent).toBe(0)
    expect(result.applied.segment).toEqual({ slug: 'saude', name: 'Saúde' })
  })

  it('keeps only requested keywords that are ACTIVE and reports the rest', async () => {
    const result = expectOk(
      await CrmApolloCampaignService.preview(
        'u1',
        'ws1',
        spec({ keywords: ['Odontología', 'pet shop'] }),
      ),
    )

    expect(result.applied.keywords).toEqual(['odontologia'])
    expect(result.applied.droppedKeywords).toEqual(['pet shop'])
    expect(search.mock.calls[0][2].filters.keywords).toBe('odontologia')
  })

  it('drops every requested keyword when no segment resolves', async () => {
    resolve.mockResolvedValue(
      ok({ keywords: [], naicsCodes: [], sicCodes: [], segments: [] }),
    )
    const result = expectOk(
      await CrmApolloCampaignService.preview(
        'u1',
        'ws1',
        spec({ keywords: ['x'], cities: ['Curitiba, Brazil'] }),
      ),
    )

    expect(result.applied.segmentNotFound).toBe(true)
    expect(result.applied.segment).toBeNull()
    expect(result.applied.droppedKeywords).toEqual(['x'])
    expect(search.mock.calls[0][2].filters.keywords).toBe('')
  })

  it('refuses a search without any filter', async () => {
    resolve.mockResolvedValue(
      ok({ keywords: [], naicsCodes: [], sicCodes: [], segments: [] }),
    )

    expectErr(
      await CrmApolloCampaignService.preview('u1', 'ws1', spec()),
      'VALIDATION_ERROR',
    )
    expect(search).not.toHaveBeenCalled()
  })

  it('returns a sample without Apollo ids or contact data', async () => {
    const result = expectOk(
      await CrmApolloCampaignService.preview('u1', 'ws1', spec()),
    )

    expect(result.sample).toHaveLength(2)
    for (const entry of result.sample) {
      expect(Object.keys(entry).sort()).toEqual([
        'alreadyImported',
        'directPhone',
        'hasEmail',
        'name',
        'organizationName',
        'title',
      ])
    }
  })

  it('caps the sample at sampleSize', async () => {
    search.mockResolvedValue(
      ok(searchResult([person(1), person(2), person(3)])),
    )
    const result = expectOk(
      await CrmApolloCampaignService.preview(
        'u1',
        'ws1',
        spec({ sampleSize: 2 }),
      ),
    )

    expect(result.sample).toHaveLength(2)
  })

  it('propagates authorization and connection errors', async () => {
    search.mockResolvedValue(err(forbidden()))

    expectErr(
      await CrmApolloCampaignService.preview('u1', 'ws1', spec()),
      'FORBIDDEN',
    )
  })

  it('logs counts only, without filters or person data', async () => {
    await CrmApolloCampaignService.preview(
      'u1',
      'ws1',
      spec({ cities: ['Curitiba, Brazil'] }),
    )

    const [event, fields] = vi.mocked(logger.info).mock.calls[0]
    expect(event).toBe('crm.apollo.campaign_preview')
    const serialized = JSON.stringify(fields)
    expect(serialized).toContain('"workspaceId":"ws1"')
    expect(serialized).not.toContain('Curitiba')
    expect(serialized).not.toContain('Ana')
    expect(serialized).not.toContain('Clínica')
  })
})
