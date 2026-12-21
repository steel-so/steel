import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  type ApolloSearchFilters,
  buildApolloSearchBody,
} from '@/src/lib/integrations/apollo'
import { err, ok } from '@/src/lib/result'
import { ApolloSearchEngine } from '../apollo-search-engine.service'
import { CrmApolloService } from '../crm-apollo.service'

vi.mock('../crm-apollo.service', () => ({
  CrmApolloService: { search: vi.fn() },
}))

const search = vi.mocked(CrmApolloService.search)
const counted = (totalEntries: number) =>
  ok({ totalEntries }) as unknown as Awaited<
    ReturnType<typeof CrmApolloService.search>
  >
const failed = () =>
  err({ code: 'APOLLO_RATE_LIMITED', message: 'x' } as never) as Awaited<
    ReturnType<typeof CrmApolloService.search>
  >

/** What the "Importar da Apollo" modal sends for the same intent. */
const modalFilters = (over: Partial<ApolloSearchFilters>) =>
  ({
    personTitles: [],
    includeSimilarTitles: true,
    seniorities: [],
    personLocations: [],
    organizationLocations: [],
    organizationDomains: [],
    employeeRanges: [],
    keywords: '',
    keywordTags: [],
    emailStatuses: [],
    ...over,
  }) satisfies ApolloSearchFilters

describe('ApolloSearchEngine', () => {
  it('"only with e-mail" narrows the search and never drops the other filters', () => {
    const base = {
      keywordTags: ['hospital'],
      cities: ['Santos, Brazil'],
      employeeRanges: [],
      titles: [],
    }
    const plain = ApolloSearchEngine.buildFilters(base).filters
    const withEmail = ApolloSearchEngine.buildFilters({
      ...base,
      onlyWithEmail: true,
    }).filters
    expect(plain.emailStatuses).toEqual([])
    expect(withEmail).toEqual({
      ...plain,
      emailStatuses: ['verified', 'likely to engage'],
    })
    expect(buildApolloSearchBody(withEmail, 1, 10)).toMatchObject({
      contact_email_status: ['verified', 'likely to engage'],
      organization_locations: ['Santos, Brazil'],
    })
  })

  it('gives the modal and the AI the same Apollo request for the same input', () => {
    const ai = ApolloSearchEngine.buildFilters({
      keywordTags: ['health, wellness & fitness', 'hospital'],
      cities: ['Santos, Brazil'],
      employeeRanges: ['11,50'],
      titles: ['Diretor', 'Contador'],
    }).filters
    // The user types the same things in the modal.
    const modal = modalFilters({
      keywordTags: ['health, wellness & fitness', 'hospital'],
      organizationLocations: ['Santos, Brazil'],
      employeeRanges: ['11,50'],
      personTitles: ['Diretor', 'Contador'],
    })

    const aiBody = buildApolloSearchBody(ai, 1, 10)
    expect(buildApolloSearchBody(modal, 1, 10)).toEqual(aiBody)
    expect(aiBody.q_organization_keyword_tags).toEqual([
      'health, wellness & fitness',
      'hospital',
    ])
    expect(aiBody.person_seniorities).toEqual(['director'])
    expect(aiBody.person_titles).toEqual(['Accountant'])
    expect(aiBody).not.toHaveProperty('organization_naics_codes')
    expect(aiBody).not.toHaveProperty('organization_sic_codes')
  })

  describe('funnelFor', () => {
    const filters = modalFilters({
      organizationLocations: ['Santos, Brazil'],
      keywordTags: ['hospital'],
      personTitles: ['Contador'],
    })

    beforeEach(() => search.mockReset())

    it('counts every stage in order with one person per page', async () => {
      search
        .mockResolvedValueOnce(counted(900))
        .mockResolvedValueOnce(counted(300))
        .mockResolvedValueOnce(counted(40))
      const result = await ApolloSearchEngine.funnelFor('u1', 'ws1', filters)
      expect(result).toEqual(
        ok([
          { label: 'Cidade', totalEntries: 900 },
          { label: 'Palavras-chave do segmento', totalEntries: 300 },
          { label: 'Cargos de decisão', totalEntries: 40 },
        ]),
      )
      expect(search).toHaveBeenCalledTimes(3)
      expect(search.mock.calls.every(([, , dto]) => dto.perPage === 1)).toBe(
        true,
      )
    })

    it('returns the error when the first count fails', async () => {
      search.mockResolvedValueOnce(failed())
      const result = await ApolloSearchEngine.funnelFor('u1', 'ws1', filters)
      expect(result.ok).toBe(false)
    })

    it('keeps the counts that worked when a later one fails', async () => {
      search.mockResolvedValueOnce(counted(900)).mockResolvedValueOnce(failed())
      const result = await ApolloSearchEngine.funnelFor('u1', 'ws1', filters)
      expect(result).toEqual(ok([{ label: 'Cidade', totalEntries: 900 }]))
      expect(search).toHaveBeenCalledTimes(2)
    })
  })
})
