import { logFields } from '@/lib/axiom/log-fields'
import { logger } from '@/lib/axiom/logger'
import { validationError } from '@/src/errors'
import {
  normalizeCatalogTerm,
  suggestKeywords,
} from '@/src/lib/integrations/apollo-catalog'
import { estimateApolloCredits } from '@/src/lib/integrations/apollo-cost'
import {
  countAgainst,
  estimateNewTotal,
  normalizeDedupeKeys,
} from '@/src/lib/integrations/apollo-dedupe'
import { isApolloPhoneRevealAvailable } from '@/src/lib/integrations/apollo-webhook'
import { err, ok, type Result } from '@/src/lib/result'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import {
  APOLLO_DEDUPE_SAMPLE_MAX,
  type ApolloCampaignPreviewInput,
  type ApolloCampaignSpec,
  type ApolloCostEstimateInput,
  type ApolloDuplicateCheckInput,
  hasCampaignSpec,
} from '@/src/schemas/crm-apollo-campaign.schema'
import {
  type ApolloSearchFiltersDTO,
  hasApolloFilters,
} from '@/src/schemas/crm-apollo.schema'
import type {
  CrmApolloCampaignPreviewDTO,
  CrmApolloCostEstimateDTO,
  CrmApolloDuplicateCheckDTO,
  CrmApolloSearchResultDTO,
} from '@/types/crm-apollo'
import { ApolloSegmentService } from './apollo-segment.service'
import { assertModuleMember } from './authz'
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
  /**
   * New vs already-existing people, as counts only. The Apollo sample is
   * matched by Apollo id (the only identity before enrichment); e-mails,
   * phones and company domains the user supplies are matched against the
   * workspace's active leads. Nothing here spends credits.
   */
  async checkDuplicates(
    actorId: string,
    workspaceId: string,
    input: ApolloDuplicateCheckInput,
  ): Promise<Result<CrmApolloDuplicateCheckDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'CREATE',
    })
    if (!membership.ok) return membership

    const withSpec = hasCampaignSpec(input)
    const { keys, invalid, ignoredGenericDomains } = normalizeDedupeKeys(input)
    const hasKeys =
      keys.emails.length + keys.phones.length + keys.domains.length > 0
    if (!withSpec && !hasKeys && ignoredGenericDomains.length === 0) {
      return err(
        validationError(
          'Informe filtros de busca (segmento, cidade, porte, cargo) ou e-mails, telefones ou domínios para checar.',
        ),
      )
    }

    let sample: CrmApolloDuplicateCheckDTO['sample'] = null
    if (withSpec) {
      const searched = await searchCampaign(
        actorId,
        workspaceId,
        input,
        input.sampleSize,
      )
      if (!searched.ok) return searched
      const people = searched.value.result.people
      const imported = people.filter((p) => p.alreadyImported).length
      sample = {
        totalEntries: searched.value.result.totalEntries,
        checked: people.length,
        alreadyImported: imported,
        new: people.length - imported,
        estimatedNewTotal: estimateNewTotal(
          searched.value.result.totalEntries,
          people.length,
          people.length - imported,
        ),
        matchedBy: 'apollo_id',
      }
    }

    let provided: CrmApolloDuplicateCheckDTO['provided'] = null
    if (hasKeys || invalid > 0 || ignoredGenericDomains.length > 0) {
      const matched = await CrmLeadRepository.findMatchingContactKeys(
        workspaceId,
        keys,
      )
      if (!matched.ok) return matched
      provided = {
        emails: countAgainst(keys.emails, matched.value.emails),
        phones: countAgainst(keys.phones, matched.value.phones),
        domains: countAgainst(keys.domains, matched.value.domains),
        invalid,
        ignoredGenericDomains,
        ...(ignoredGenericDomains.length > 0
          ? {
              notice: `Domínios de e-mail genéricos foram ignorados na checagem por domínio: ${ignoredGenericDomains.join(', ')}.`,
            }
          : {}),
      }
    }

    // Counts only: never the keys, filters or which lead matched (LGPD).
    logger.info(
      'crm.apollo.duplicate_check',
      logFields(
        { component: 'CrmApolloCampaignService', workspaceId },
        {
          sampleChecked: sample?.checked ?? null,
          sampleExisting: sample?.alreadyImported ?? null,
          emails: provided?.emails.total ?? 0,
          emailsExisting: provided?.emails.existing ?? 0,
          phones: provided?.phones.total ?? 0,
          phonesExisting: provided?.phones.existing ?? 0,
          domains: provided?.domains.total ?? 0,
          domainsExisting: provided?.domains.existing ?? 0,
          invalid,
          ignoredGenericDomains: ignoredGenericDomains.length,
        },
      ),
    )
    return ok({ sample, provided })
  },
  /**
   * Credits an import of this search would cost, and the Apollo balance, so
   * the user sees both before confirming anything. The estimate reads one
   * 0-credit sample page; it never enriches (`bulk_match`) and never spends.
   */
  async estimateCost(
    actorId: string,
    workspaceId: string,
    input: ApolloCostEstimateInput,
  ): Promise<Result<CrmApolloCostEstimateDTO>> {
    const searched = await searchCampaign(
      actorId,
      workspaceId,
      input,
      APOLLO_DEDUPE_SAMPLE_MAX,
    )
    if (!searched.ok) return searched
    const { result } = searched.value
    const people = result.people
    const estimate = estimateApolloCredits({
      totalEntries: result.totalEntries,
      requested: input.quantity,
      revealPhones: input.revealPhones,
      sample: {
        checked: people.length,
        new: people.filter((p) => !p.alreadyImported).length,
        withPhone: people.filter((p) => p.directPhone !== 'NO').length,
      },
    })
    logger.info(
      'crm.apollo.cost_estimate',
      logFields(
        { component: 'CrmApolloCampaignService', workspaceId },
        {
          totalEntries: result.totalEntries,
          quantity: estimate.quantity,
          estimatedNew: estimate.estimatedNew,
          revealPhones: estimate.revealPhones,
          expectedCredits: estimate.credits.expected,
          maxCredits: estimate.credits.max,
          maxCreditsWithoutPhones: estimate.credits.maxWithoutPhones,
        },
      ),
    )
    return ok({
      creditsSpent: 0,
      totalEntries: result.totalEntries,
      ...estimate,
      isEstimate: true,
      message: `Estimativa (não é valor exato): teto de ${estimate.credits.max} créditos Apollo (${estimate.estimatedNew} novos × 9, com celular). Sem celular, o teto é ${estimate.credits.maxWithoutPhones}.`,
      phoneRevealAvailable: isApolloPhoneRevealAvailable(),
      balance: {
        known: false,
        credits: null,
        message:
          'Saldo de créditos desconhecido: a API do Apollo usada pelo Steel não informa o saldo. Confira no painel da Apollo antes de confirmar.',
      },
      sampleChecked: people.length,
    })
  },
}
