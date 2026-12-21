import { APOLLO_REACHABLE_EMAIL_STATUSES } from '@/src/lib/integrations/apollo'
import {
  apolloFunnelStages,
  splitTitlesBySeniority,
} from '@/src/lib/integrations/apollo-search-strategy'
import { ok, type Result } from '@/src/lib/result'
import type { ApolloSearchFiltersDTO } from '@/src/schemas/crm-apollo.schema'
import { CrmApolloService } from './crm-apollo.service'

/**
 * The one Apollo people-search engine (ADR 0086). The modal and the Steel AI
 * preview build their filters here and run them through
 * `CrmApolloService.search`, so both send the same request and get the same
 * total. Every call is a 0-credit people search.
 */

export type ApolloFunnelStep = { label: string; totalEntries: number }

export interface ApolloSearchInput {
  /** Exact company keywords (one catalog keyword = one term). */
  keywordTags: string[]
  cities: string[]
  employeeRanges: string[]
  titles: string[]
  /** Only people with a verified or likely-to-engage e-mail. */
  onlyWithEmail?: boolean
}

export const ApolloSearchEngine = {
  /** Input -> filters, with the decision-level roles as seniorities. */
  buildFilters(input: ApolloSearchInput): {
    filters: ApolloSearchFiltersDTO
    titles: string[]
    seniorities: string[]
  } {
    const roles = splitTitlesBySeniority(input.titles)
    return {
      filters: {
        personTitles: roles.titles,
        includeSimilarTitles: true,
        seniorities: roles.seniorities,
        personLocations: [],
        organizationLocations: input.cities,
        organizationDomains: [],
        employeeRanges: input.employeeRanges,
        keywords: '',
        keywordTags: input.keywordTags,
        emailStatuses: input.onlyWithEmail
          ? [...APOLLO_REACHABLE_EMAIL_STATUSES]
          : [],
      },
      titles: roles.originals,
      seniorities: roles.seniorities,
    }
  },

  /**
   * Total after each filter, cumulative. The last step reuses `finalTotal`
   * when the caller has it, else it is counted too. The counts run one after
   * the other and stop at the first failure (a rate limit, for one), so the
   * funnel shows what succeeded and never blocks the search. A failure of
   * the FIRST count is returned as the error (no access, no key).
   */
  async funnelFor(
    actorId: string,
    workspaceId: string,
    filters: ApolloSearchFiltersDTO,
    finalTotal?: number,
  ): Promise<Result<ApolloFunnelStep[]>> {
    const stages = apolloFunnelStages(filters)
    const empty: ApolloSearchFiltersDTO = {
      ...filters,
      personTitles: [],
      seniorities: [],
      organizationLocations: [],
      employeeRanges: [],
      keywords: '',
      keywordTags: [],
    }
    const steps: ApolloFunnelStep[] = []
    let current = empty
    for (const [index, { label, part }] of stages.entries()) {
      current = { ...current, ...part }
      if (index === stages.length - 1 && finalTotal !== undefined) {
        steps.push({ label, totalEntries: finalTotal })
        break
      }
      const counted = await CrmApolloService.search(actorId, workspaceId, {
        filters: current,
        page: 1,
        perPage: 1,
      })
      if (!counted.ok) {
        if (steps.length === 0) return counted
        break
      }
      steps.push({ label, totalEntries: counted.value.totalEntries })
    }
    return ok(steps)
  },

  /** Same as `funnelFor`, but never fails: what could not be counted is left out. */
  async funnel(
    actorId: string,
    workspaceId: string,
    filters: ApolloSearchFiltersDTO,
    finalTotal: number,
  ): Promise<ApolloFunnelStep[]> {
    const steps = await ApolloSearchEngine.funnelFor(
      actorId,
      workspaceId,
      filters,
      finalTotal,
    )
    return steps.ok ? steps.value : []
  },
}
