import { logFields } from '@/lib/axiom/log-fields'
import { logger } from '@/lib/axiom/logger'
import { validationError } from '@/src/errors'
import {
  normalizeCatalogTerm,
  suggestKeywords,
} from '@/src/lib/integrations/apollo-catalog'
import { err, ok, type Result } from '@/src/lib/result'
import type {
  ApolloCampaignPreviewInput,
  ApolloCampaignSpec,
} from '@/src/schemas/crm-apollo-campaign.schema'
import {
  type ApolloSearchFiltersDTO,
  hasApolloFilters,
} from '@/src/schemas/crm-apollo.schema'
import type {
  CrmApolloCampaignPreviewDTO,
  CrmApolloSearchResultDTO,
} from '@/types/crm-apollo'
import { ApolloSegmentService } from './apollo-segment.service'
import { CrmApolloService } from './crm-apollo.service'

/**
 * Read-only Apollo campaign preview for the Steel AI (ADR 0078). Builds the
 * people search from the global catalog (ACTIVE keywords only, ADR 0077) plus
 * the user's filters and runs it with the WORKSPACE's own Apollo connection.
 * Only the 0-credit people search is used: never enrichment (`bulk_match`).
 * Authorization is the one of `CrmApolloService.search` (CRM, leads CREATE).
 */

type Applied = CrmApolloCampaignPreviewDTO['applied']

export interface BuiltCampaignSearch {
  filters: ApolloSearchFiltersDTO
  applied: Applied
}

/** Spec -> Apollo filters, resolving the segment against the catalog. */
export async function buildCampaignSearch(
  spec: ApolloCampaignSpec,
): Promise<Result<BuiltCampaignSearch>> {
  const resolved = spec.segment
    ? await ApolloSegmentService.resolve(spec.segment)
    : null
  if (resolved && !resolved.ok) return resolved
  const catalog = resolved?.ok ? resolved.value : null

  const segmentFound = !!catalog && catalog.segments.length > 0
  const catalogKeywords = catalog ? suggestKeywords(catalog.keywords) : []

  let keywords = catalogKeywords
  const droppedKeywords: string[] = []
  if (spec.keywords.length > 0) {
    // Only what the catalog holds as ACTIVE for the resolved segment.
    const allowed = new Map(
      (catalog?.keywords ?? []).map((term) => [
        normalizeCatalogTerm(term),
        term,
      ]),
    )
    keywords = []
    for (const wanted of spec.keywords) {
      const term = allowed.get(normalizeCatalogTerm(wanted))
      if (term) keywords.push(term)
      else droppedKeywords.push(wanted)
    }
    keywords = [...new Set(keywords)]
  }

  const naicsCodes = catalog?.naicsCodes ?? []
  const sicCodes = catalog?.sicCodes ?? []
  const filters: ApolloSearchFiltersDTO = {
    personTitles: spec.titles,
    includeSimilarTitles: true,
    seniorities: [],
    personLocations: [],
    organizationLocations: spec.cities,
    organizationDomains: [],
    employeeRanges: spec.employeeRanges,
    keywords: keywords.join(', '),
    emailStatuses: [],
    organizationNaicsCodes: naicsCodes,
    organizationSicCodes: sicCodes,
  }
  if (!hasApolloFilters(filters)) {
    return err(
      validationError(
        spec.segment
          ? 'Segmento não encontrado no catálogo e nenhum outro filtro informado. Informe cidade, porte ou cargo, ou um segmento do catálogo.'
          : 'Informe um segmento do catálogo ou ao menos um filtro (cidade, porte, cargo).',
      ),
    )
  }
  return ok({
    filters,
    applied: {
      segment: catalog && segmentFound ? catalog.segments[0] : null,
      segmentNotFound: !!spec.segment && !segmentFound,
      keywords,
      droppedKeywords,
      naicsCodes,
      sicCodes,
      cities: spec.cities,
      employeeRanges: spec.employeeRanges,
      titles: spec.titles,
    },
  })
}

/** Runs the 0-credit people search for a spec (shared by every read tool). */
export async function searchCampaign(
  actorId: string,
  workspaceId: string,
  spec: ApolloCampaignSpec,
  perPage: number,
): Promise<
  Result<{ built: BuiltCampaignSearch; result: CrmApolloSearchResultDTO }>
> {
  const built = await buildCampaignSearch(spec)
  if (!built.ok) return built
  const result = await CrmApolloService.search(actorId, workspaceId, {
    filters: built.value.filters,
    page: 1,
    perPage,
  })
  if (!result.ok) return result
  return ok({ built: built.value, result: result.value })
}

export const CrmApolloCampaignService = {
  /** Count + a small sample, without credits and without personal contacts. */
  async preview(
    actorId: string,
    workspaceId: string,
    input: ApolloCampaignPreviewInput,
  ): Promise<Result<CrmApolloCampaignPreviewDTO>> {
    const searched = await searchCampaign(
      actorId,
      workspaceId,
      input,
      input.sampleSize,
    )
    if (!searched.ok) return searched
    const { built, result } = searched.value
    const sample = result.people.slice(0, input.sampleSize).map((person) => ({
      name: person.name,
      title: person.title,
      organizationName: person.organizationName,
      hasEmail: person.hasEmail,
      directPhone: person.directPhone,
      alreadyImported: person.alreadyImported,
    }))
    // Counts only: no filter text, no person data (LGPD).
    logger.info(
      'crm.apollo.campaign_preview',
      logFields(
        { component: 'CrmApolloCampaignService', workspaceId },
        {
          totalEntries: result.totalEntries,
          sampleSize: sample.length,
          segmentFound: built.applied.segment !== null,
          keywordCount: built.applied.keywords.length,
          droppedKeywordCount: built.applied.droppedKeywords.length,
        },
      ),
    )
    return ok({
      totalEntries: result.totalEntries,
      creditsSpent: 0,
      sample,
      applied: built.applied,
    })
  },
}
