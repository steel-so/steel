import { logFields } from '@/lib/axiom/log-fields'
import { logger } from '@/lib/axiom/logger'
import {
  APOLLO_LOW_SPECIFICITY_TERMS,
  normalizeCatalogTerm,
} from '@/src/lib/integrations/apollo-catalog'
import type { ApolloEnrichedPerson } from '@/src/lib/integrations/apollo-client'
import { ApolloKeywordRepository } from '@/src/repositories/apollo-keyword.repository'

/** Longest term kept (Apollo keywords are short phrases). */
const MAX_TERM_LENGTH = 100

type HarvestSource = Pick<
  ApolloEnrichedPerson,
  'organizationKeywords' | 'organizationIndustries'
>

/**
 * Keywords and industries of the companies, as plain terms (LGPD: no people
 * data). Low-specificity terms ("services", "b2c"...) are never harvested.
 */
export function collectHarvestTerms(people: HarvestSource[]): string[] {
  const terms: string[] = []
  for (const person of people) {
    for (const term of [
      ...(person.organizationKeywords ?? []),
      ...(person.organizationIndustries ?? []),
    ]) {
      if (term.length === 0 || term.length > MAX_TERM_LENGTH) continue
      if (APOLLO_LOW_SPECIFICITY_TERMS.has(normalizeCatalogTerm(term))) continue
      terms.push(term)
    }
  }
  return terms
}

export const ApolloHarvestService = {
  /**
   * Continuous harvest: stores the keywords/industries that already came in
   * the paid import answer (no extra call). Deduped against the global
   * catalog; a failure only logs, it never fails the import.
   */
  async recordFromEnriched(people: HarvestSource[]): Promise<void> {
    const terms = collectHarvestTerms(people)
    if (terms.length === 0) return
    const added = await ApolloKeywordRepository.addMany(terms, 'HARVEST')
    if (!added.ok) {
      logger.warn(
        'crm.apollo.harvest_failed',
        logFields(
          { component: 'ApolloHarvestService' },
          { code: added.error.code },
        ),
      )
    }
  },
}
