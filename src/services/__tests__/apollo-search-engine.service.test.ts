import { describe, expect, it, vi } from 'vitest'
import {
  type ApolloSearchFilters,
  buildApolloSearchBody,
} from '@/src/lib/integrations/apollo'
import { ApolloSearchEngine } from '../apollo-search-engine.service'

vi.mock('../crm-apollo.service', () => ({
  CrmApolloService: { search: vi.fn() },
}))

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
    expect(aiBody.person_titles).toEqual(['Contador'])
    expect(aiBody).not.toHaveProperty('organization_naics_codes')
    expect(aiBody).not.toHaveProperty('organization_sic_codes')
  })
})
