import { auditMutation } from '@/lib/axiom/audit'
import { logFields } from '@/lib/axiom/log-fields'
import { logger } from '@/lib/axiom/logger'
import { forbidden, validationError } from '@/src/errors'
import type { AppError } from '@/src/errors/app-error'
import { APOLLO_MAX_PER_PAGE } from '@/src/lib/integrations/apollo'
import {
  APOLLO_AI_IMPORT_MAX_CONTACTS,
  APOLLO_AI_IMPORT_MAX_CREDITS,
  APOLLO_AI_IMPORT_MAX_PAGES,
  apolloImportCreditCeiling,
} from '@/src/lib/integrations/apollo-ai-import'
import {
  normalizeCatalogTerm,
  suggestKeywords,
} from '@/src/lib/integrations/apollo-catalog'
import {
  type ApolloCostEstimate,
  estimateApolloCredits,
} from '@/src/lib/integrations/apollo-cost'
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
  type ApolloProposeImportInput,
  hasCampaignSpec,
} from '@/src/schemas/crm-apollo-campaign.schema'
import {
  type ApolloSearchFiltersDTO,
  hasApolloFilters,
} from '@/src/schemas/crm-apollo.schema'
import type {
  CrmApolloAiImportResultDTO,
  CrmApolloCampaignPreviewDTO,
  CrmApolloCostEstimateDTO,
  CrmApolloDuplicateCheckDTO,
  CrmApolloImportPlanDTO,
  CrmApolloSearchResultDTO,
} from '@/types/crm-apollo'
import { ApolloSegmentService } from './apollo-segment.service'
import { assertModuleMember } from './authz'
import { CrmApolloService } from './crm-apollo.service'
import { CrmMailingListService } from './crm-mailing-list.service'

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

/** Active segments listed in the refusal (a reasonable cap). */
const SEGMENT_LIST_LIMIT = 15

/** Refusal that tells which ACTIVE catalog segments the user can pick. */
async function segmentRequiredError(
  spec: ApolloCampaignSpec,
  notFound: boolean,
): Promise<AppError> {
  const requested = spec.segment
  const active = await ApolloSegmentService.listActive(SEGMENT_LIST_LIMIT)
  const available = active.ok ? active.value : []
  const list =
    available.length > 0
      ? ` Segmentos ativos: ${available.map((s) => `${s.name} (${s.slug})`).join(', ')}.`
      : ' Não há segmentos ativos no catálogo no momento.'
  const lead = notFound
    ? `Segmento “${requested}” não encontrado no catálogo ativo. A busca não roda só com cidade ou porte.`
    : 'Informe um segmento ativo do catálogo ou um cargo: a busca não roda só com cidade ou porte.'
  return validationError(`${lead}${list} Escolha um segmento ou refine.`, {
    availableSegments: available,
    applied: {
      segment: null,
      segmentNotFound: notFound,
      cities: spec.cities,
      employeeRanges: spec.employeeRanges,
      titles: spec.titles,
    },
  })
}

/**
 * Role words that mean a decision level, not a literal job title. Apollo
 * matches them better as a seniority (with similar titles on), like the
 * "Importar da Apollo" modal does.
 */
const SENIORITY_BY_ROLE: Record<string, string> = {
  proprietario: 'owner',
  proprietaria: 'owner',
  dono: 'owner',
  dona: 'owner',
  owner: 'owner',
  fundador: 'founder',
  fundadora: 'founder',
  founder: 'founder',
  ceo: 'c_suite',
  cfo: 'c_suite',
  coo: 'c_suite',
  cto: 'c_suite',
  cmo: 'c_suite',
  presidente: 'c_suite',
  socio: 'partner',
  socia: 'partner',
  partner: 'partner',
  diretor: 'director',
  diretora: 'director',
  director: 'director',
  gerente: 'manager',
  manager: 'manager',
}

/** Splits spec titles into Apollo seniorities and the literal titles left. */
export function splitTitlesBySeniority(titles: string[]): {
  seniorities: string[]
  titles: string[]
} {
  const seniorities = new Set<string>()
  const rest: string[] = []
  for (const title of titles) {
    const key = title
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .trim()
    const seniority = SENIORITY_BY_ROLE[key]
    if (seniority) seniorities.add(seniority)
    else rest.push(title)
  }
  return { seniorities: [...seniorities], titles: rest }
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

  // A segment the catalog does not hold as ACTIVE never turns into a broad
  // search by city or size alone; neither does a request with no segment,
  // catalog keyword or title at all.
  const noSegmentFound = !!spec.segment && !segmentFound
  const nothingStrong =
    !spec.segment && keywords.length === 0 && spec.titles.length === 0
  if (noSegmentFound || nothingStrong) {
    return err(await segmentRequiredError(spec, noSegmentFound))
  }

  const naicsCodes = catalog?.naicsCodes ?? []
  const sicCodes = catalog?.sicCodes ?? []
  const roles = splitTitlesBySeniority(spec.titles)
  const filters: ApolloSearchFiltersDTO = {
    personTitles: roles.titles,
    includeSimilarTitles: true,
    seniorities: roles.seniorities,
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
      titles: roles.titles,
      seniorities: roles.seniorities,
    },
  })
}

/** Largest funnel: city, keywords, codes, size, roles. */
type FunnelStep = { label: string; totalEntries: number }

/**
 * Total after each filter, cumulative, each a 0-credit count (one result per
 * page). The last step is the real search, reused. A step whose count fails
 * is left out; the funnel never blocks the preview.
 */
async function buildFunnel(
  actorId: string,
  workspaceId: string,
  filters: ApolloSearchFiltersDTO,
  finalTotal: number,
): Promise<FunnelStep[]> {
  const stages: Array<[string, Partial<ApolloSearchFiltersDTO>]> = [
    ['Cidade', { organizationLocations: filters.organizationLocations }],
    ['Palavras-chave do segmento', { keywords: filters.keywords }],
    [
      'Códigos NAICS/SIC do segmento',
      {
        organizationNaicsCodes: filters.organizationNaicsCodes,
        organizationSicCodes: filters.organizationSicCodes,
      },
    ],
    ['Porte', { employeeRanges: filters.employeeRanges }],
    [
      'Cargos de decisão',
      { personTitles: filters.personTitles, seniorities: filters.seniorities },
    ],
  ]
  const empty: ApolloSearchFiltersDTO = {
    ...filters,
    personTitles: [],
    seniorities: [],
    organizationLocations: [],
    employeeRanges: [],
    keywords: '',
    organizationNaicsCodes: [],
    organizationSicCodes: [],
  }
  const used = stages.filter(([, part]) =>
    Object.values(part).some((value) =>
      typeof value === 'string' ? value !== '' : (value?.length ?? 0) > 0,
    ),
  )
  const steps: FunnelStep[] = []
  let current = empty
  for (const [index, [label, part]] of used.entries()) {
    current = { ...current, ...part }
    if (index === used.length - 1) {
      steps.push({ label, totalEntries: finalTotal })
      break
    }
    const counted = await CrmApolloService.search(actorId, workspaceId, {
      filters: current,
      page: 1,
      perPage: 1,
    })
    if (counted.ok) {
      steps.push({ label, totalEntries: counted.value.totalEntries })
    }
  }
  return steps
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
  // The result marks who is already imported (`alreadyImported`) and feeds
  // the new-vs-existing counts: that is a read of leads, so VIEW is needed
  // besides the CREATE the Apollo search asks for. Refused with no data.
  const reading = await assertModuleMember(actorId, workspaceId, 'CRM', {
    resource: 'leads',
    action: 'VIEW',
  })
  if (!reading.ok) {
    return err(
      forbidden(
        'Você precisa de permissão para ver leads (CRM) para consultar a Apollo por aqui: a prévia mostra quem já foi importado.',
      ),
    )
  }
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

/** Cost estimate (and its DTO) of importing what a 0-credit search found. */
function costEstimateOf(
  result: CrmApolloSearchResultDTO,
  input: { quantity?: number; revealPhones: boolean },
): { dto: CrmApolloCostEstimateDTO; estimate: ApolloCostEstimate } {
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
  return {
    estimate,
    dto: {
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
    },
  }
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
        { component: 'CrmApolloCampaignService', workspaceId, actorId },
        {
          totalEntries: result.totalEntries,
          sampleSize: sample.length,
          segmentFound: built.applied.segment !== null,
          keywordCount: built.applied.keywords.length,
          droppedKeywordCount: built.applied.droppedKeywords.length,
        },
      ),
    )
    const funnel = await buildFunnel(
      actorId,
      workspaceId,
      built.filters,
      result.totalEntries,
    )
    return ok({
      totalEntries: result.totalEntries,
      creditsSpent: 0,
      sample,
      funnel,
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
      // Matching typed keys against the workspace's leads discloses whether
      // a person is already there: that is a read of leads (VIEW), not only
      // the CREATE the Apollo search asks for.
      const reading = await assertModuleMember(actorId, workspaceId, 'CRM', {
        resource: 'leads',
        action: 'VIEW',
      })
      if (!reading.ok) return reading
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
        { component: 'CrmApolloCampaignService', workspaceId, actorId },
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
    const { dto, estimate } = costEstimateOf(searched.value.result, input)
    logger.info(
      'crm.apollo.cost_estimate',
      logFields(
        { component: 'CrmApolloCampaignService', workspaceId, actorId },
        {
          totalEntries: dto.totalEntries,
          quantity: estimate.quantity,
          estimatedNew: estimate.estimatedNew,
          revealPhones: estimate.revealPhones,
          expectedCredits: estimate.credits.expected,
          maxCredits: estimate.credits.max,
          maxCreditsWithoutPhones: estimate.credits.maxWithoutPhones,
        },
      ),
    )
    return ok(dto)
  },
  /**
   * What an AI-proposed import would do, for the confirmation preview. Reads
   * only (one 0-credit sample page) and refuses, before any confirmation is
   * offered, a quantity or a worst-case credit cost above the AI import
   * ceilings (ADR 0078). Needs the rights to create leads AND mailing lists.
   */
  async planImport(
    actorId: string,
    workspaceId: string,
    input: ApolloProposeImportInput,
  ): Promise<Result<CrmApolloImportPlanDTO>> {
    const lists = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'email',
      action: 'CREATE',
    })
    if (!lists.ok) return lists
    if (input.quantity > APOLLO_AI_IMPORT_MAX_CONTACTS) {
      return err(
        validationError(
          `A importação por IA aceita no máximo ${APOLLO_AI_IMPORT_MAX_CONTACTS} contatos por vez. Peça uma quantidade menor.`,
        ),
      )
    }
    const searched = await searchCampaign(
      actorId,
      workspaceId,
      input,
      APOLLO_DEDUPE_SAMPLE_MAX,
    )
    if (!searched.ok) return searched
    const { built, result } = searched.value
    const { dto, estimate } = costEstimateOf(result, input)
    if (estimate.quantity < 1) {
      return err(validationError('Nenhuma pessoa encontrada nesta busca.'))
    }
    if (estimate.estimatedNew < 1) {
      return err(
        validationError(
          'Todas as pessoas desta busca já foram importadas do Apollo; não há o que importar.',
        ),
      )
    }
    if (input.revealPhones && !dto.phoneRevealAvailable) {
      return err(
        validationError(
          'A revelação de telefones exige que o Steel esteja publicado em HTTPS. Proponha a importação sem telefones.',
        ),
      )
    }
    const ceilingCredits = apolloImportCreditCeiling(
      estimate.estimatedNew,
      input.revealPhones,
    )
    if (ceilingCredits > APOLLO_AI_IMPORT_MAX_CREDITS) {
      return err(
        validationError(
          `O teto de ${ceilingCredits} créditos passa do limite de ${APOLLO_AI_IMPORT_MAX_CREDITS} por importação feita por IA. Peça menos contatos${input.revealPhones ? ' ou sem telefones' : ''}.`,
        ),
      )
    }
    logger.info(
      'crm.apollo.import_planned',
      logFields(
        { component: 'CrmApolloCampaignService', workspaceId, actorId },
        {
          totalEntries: dto.totalEntries,
          quantity: estimate.quantity,
          estimatedNew: estimate.estimatedNew,
          revealPhones: input.revealPhones,
          ceilingCredits,
        },
      ),
    )
    return ok({
      creditsSpent: 0,
      listName: input.listName,
      totalEntries: dto.totalEntries,
      quantity: estimate.quantity,
      estimatedNew: estimate.estimatedNew,
      revealPhones: input.revealPhones,
      isEstimate: true,
      credits: estimate.credits,
      ceilingCredits,
      message: input.revealPhones
        ? `Estimativa (não é valor exato): teto de ${ceilingCredits} créditos Apollo (${estimate.estimatedNew} novos × 9, com celular).`
        : `Estimativa (não é valor exato): teto de ${ceilingCredits} créditos Apollo (${estimate.estimatedNew} novos × 1, sem celular).`,
      balance: dto.balance,
      applied: built.applied,
      limits: {
        maxContacts: APOLLO_AI_IMPORT_MAX_CONTACTS,
        maxCredits: APOLLO_AI_IMPORT_MAX_CREDITS,
      },
    })
  },
  /**
   * Runs a confirmed AI import with the existing Apollo import service: finds
   * the people of the search not yet imported from Apollo (deduped by Apollo id only: leads from other sources can be imported again), creates the mailing
   * list and queues the import, whose worker is the only thing that spends
   * credits. Re-checks the ceilings against the people actually found. Called
   * only from the confirmation route (ADR 0018), which claims the pending
   * action atomically, so a second confirmation never gets here.
   */
  async runImport(
    actorId: string,
    workspaceId: string,
    input: ApolloProposeImportInput,
  ): Promise<Result<CrmApolloAiImportResultDTO>> {
    const planned = await CrmApolloCampaignService.planImport(
      actorId,
      workspaceId,
      input,
    )
    if (!planned.ok) return planned
    const built = await buildCampaignSearch(input)
    if (!built.ok) return built

    const wanted = Math.min(input.quantity, planned.value.quantity)
    const apolloIds: string[] = []
    const seen = new Set<string>()
    for (let page = 1; page <= APOLLO_AI_IMPORT_MAX_PAGES; page++) {
      const found = await CrmApolloService.search(actorId, workspaceId, {
        filters: built.value.filters,
        page,
        perPage: APOLLO_MAX_PER_PAGE,
      })
      if (!found.ok) return found
      for (const person of found.value.people) {
        if (person.alreadyImported || seen.has(person.id)) continue
        seen.add(person.id)
        apolloIds.push(person.id)
        if (apolloIds.length >= wanted) break
      }
      if (
        apolloIds.length >= wanted ||
        found.value.people.length === 0 ||
        page >= found.value.totalPages
      ) {
        break
      }
    }
    if (apolloIds.length === 0) {
      return err(
        validationError(
          'Nenhuma pessoa nova encontrada agora; nada foi importado.',
        ),
      )
    }
    const ceilingCredits = apolloImportCreditCeiling(
      apolloIds.length,
      input.revealPhones,
    )
    if (ceilingCredits > APOLLO_AI_IMPORT_MAX_CREDITS) {
      return err(
        validationError(
          `O teto de ${ceilingCredits} créditos passa do limite de ${APOLLO_AI_IMPORT_MAX_CREDITS} por importação feita por IA; nada foi importado.`,
        ),
      )
    }

    const list = await CrmMailingListService.create(actorId, workspaceId, {
      name: input.listName,
      description: 'Importada do Apollo pela Steel IA',
    })
    if (!list.ok) return list
    const created = await CrmApolloService.createImport(actorId, workspaceId, {
      source: 'SEARCH',
      filters: built.value.filters,
      apolloIds,
      mailingListId: list.value.id,
      revealPhones: input.revealPhones,
      contactMode: 'ALL',
    })
    if (!created.ok) {
      // Do not leave an empty list behind when the import never started.
      const removed = await CrmMailingListService.remove(
        actorId,
        workspaceId,
        list.value.id,
      )
      if (!removed.ok) {
        logger.error(
          'crm.apollo.import_list_cleanup_failed',
          logFields(
            { component: 'CrmApolloCampaignService', workspaceId, actorId },
            { cause: removed.error.code },
          ),
        )
      }
      return created
    }

    // Counts and ids only: never the filters' text or any person (LGPD).
    auditMutation({
      entity: 'crm_apollo_import',
      action: 'confirm',
      actorId,
      targetId: created.value.id,
      meta: {
        workspaceId,
        requested: apolloIds.length,
        mailingListId: list.value.id,
        revealPhones: input.revealPhones,
        ceilingCredits,
      },
    })
    logger.info(
      'crm.apollo.import_confirmed',
      logFields(
        { component: 'CrmApolloCampaignService', workspaceId, actorId },
        {
          importId: created.value.id,
          requested: apolloIds.length,
          revealPhones: input.revealPhones,
          ceilingCredits,
        },
      ),
    )
    return ok({
      importId: created.value.id,
      mailingListId: list.value.id,
      listName: list.value.name,
      requested: apolloIds.length,
      revealPhones: input.revealPhones,
      ceilingCredits,
    })
  },
}
