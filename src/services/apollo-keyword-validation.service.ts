import { logFields } from '@/lib/axiom/log-fields'
import { logger } from '@/lib/axiom/logger'
import type { ApolloSearchFilters } from '@/src/lib/integrations/apollo'
import { getApolloCatalogApiKey } from '@/src/lib/integrations/apollo-catalog-key'
import { ApolloClient } from '@/src/lib/integrations/apollo-client'
import { ok, type Result } from '@/src/lib/result'
import { ApolloKeywordRepository } from '@/src/repositories/apollo-keyword.repository'

/** Keywords counted per tick (each is one 0-credit people search). */
export const APOLLO_VALIDATION_BATCH = 40
/** A count older than this is recounted. */
export const APOLLO_VALIDATION_STALE_MS = 7 * 24 * 60 * 60 * 1000
/**
 * Stop the tick when this few requests are left in the minute window, leaving
 * room for the workspaces' own searches that share the same Apollo key.
 */
export const APOLLO_VALIDATION_MIN_MINUTE_LEFT = 5
/**
 * The catalog targets the Brazilian market: counts are scoped to it. This is
 * the one place to change the scope.
 */
export const APOLLO_VALIDATION_LOCATIONS: string[] = ['Brazil']

function filtersFor(term: string): ApolloSearchFilters {
  return {
    personTitles: [],
    includeSimilarTitles: false,
    seniorities: [],
    personLocations: [],
    organizationLocations: APOLLO_VALIDATION_LOCATIONS,
    organizationDomains: [],
    employeeRanges: [],
    keywords: term,
    emailStatuses: [],
    organizationNaicsCodes: [],
    organizationSicCodes: [],
  }
}

export type KeywordValidationOutcome = {
  checked: number
  /** Why the tick ended early (null when the batch was done). */
  stopped: 'no_key' | 'rate_limited' | 'key_rejected' | null
}

export const ApolloKeywordValidationService = {
  /**
   * Counts the due keywords with `searchPeople` (0 credits, `totalEntries`
   * only), recording `lastCount`/`lastCountAt`; a keyword with 0 becomes
   * INACTIVE. Honors the rate limit read from the response headers and ends
   * the tick early instead of waiting.
   */
  async run(
    now: Date = new Date(),
  ): Promise<Result<KeywordValidationOutcome>> {
    // The key comes from the worker env only (never from a workspace). Without
    // it the job is a no-op, before touching the database.
    const apiKey = getApolloCatalogApiKey()
    if (!apiKey) {
      logger.warn(
        'apollo.keyword_validation.no_key',
        logFields({ component: 'ApolloKeywordValidationService' }, {}),
      )
      return ok({ checked: 0, stopped: 'no_key' })
    }

    const due = await ApolloKeywordRepository.listForValidation(
      APOLLO_VALIDATION_BATCH,
      new Date(now.getTime() - APOLLO_VALIDATION_STALE_MS),
    )
    if (!due.ok) return due
    if (due.value.length === 0) return ok({ checked: 0, stopped: null })

    let checked = 0
    for (const keyword of due.value) {
      const counted = await ApolloClient.searchPeople(
        apiKey,
        filtersFor(keyword.term),
        1,
        1,
      )
      if (!counted.ok) {
        const code = counted.error.code
        const stopped =
          code === 'CRM_APOLLO_RATE_LIMITED'
            ? 'rate_limited'
            : code === 'CRM_APOLLO_INVALID_KEY' ||
                code === 'CRM_APOLLO_FORBIDDEN'
              ? 'key_rejected'
              : null
        if (stopped) return ok({ checked, stopped })
        logger.warn(
          'apollo.keyword_validation.count_failed',
          logFields({ component: 'ApolloKeywordValidationService' }, { code }),
        )
        continue
      }
      const saved = await ApolloKeywordRepository.recordCount(
        keyword.id,
        counted.value.data.totalEntries,
        now,
      )
      if (!saved.ok) return saved
      checked += 1

      const minuteLeft = counted.value.rateLimit.minuteLeft
      if (
        minuteLeft !== null &&
        minuteLeft <= APOLLO_VALIDATION_MIN_MINUTE_LEFT
      ) {
        return ok({ checked, stopped: 'rate_limited' })
      }
    }
    return ok({ checked, stopped: null })
  },
}
