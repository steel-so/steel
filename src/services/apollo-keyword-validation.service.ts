import type { ApolloKeyword } from '@prisma/client'
import { logFields } from '@/lib/axiom/log-fields'
import { logger } from '@/lib/axiom/logger'
import type { ApolloSearchFilters } from '@/src/lib/integrations/apollo'
import { getApolloCatalogApiKey } from '@/src/lib/integrations/apollo-catalog-key'
import { ApolloClient } from '@/src/lib/integrations/apollo-client'
import { ok, type Result } from '@/src/lib/result'
import { ApolloKeywordRepository } from '@/src/repositories/apollo-keyword.repository'
import { WorkspaceIntegrationRepository } from '@/src/repositories/workspace-integration.repository'
import { decryptSdIntegrationToken } from './sd-integration-credentials'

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
 * Keywords counted with one workspace key per tick: small batches spread the
 * load over the workspaces' keys (the env key may use the whole batch).
 */
export const APOLLO_VALIDATION_PER_WORKSPACE_KEY = 10
/** Length of one tick (the cron is every 20 minutes): drives the rotation. */
export const APOLLO_VALIDATION_TICK_MS = 20 * 60 * 1000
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

type KeySource = {
  key: string
  /** Workspace connection to flag when Apollo rejects the key (null: env). */
  integrationId: string | null
  limit: number
}

type KeyOutcome = { used: number; end: 'done' | 'rate_limited' | 'rejected' }

/** Rotates the start so each tick begins on a different workspace. */
export function rotate<T>(items: T[], now: Date): T[] {
  if (items.length === 0) return items
  const start = Math.floor(now.getTime() / APOLLO_VALIDATION_TICK_MS)
  const offset = start % items.length
  return [...items.slice(offset), ...items.slice(0, offset)]
}

/**
 * Key order: the optional platform key (`APOLLO_CATALOG_API_KEY`) when set,
 * otherwise the workspaces' valid Apollo connections in rotation. Workspace
 * keys are only ever used for zero-credit count searches and are decrypted
 * lazily, one at a time, with the same helper as the manual search.
 */
async function* keySources(now: Date): AsyncGenerator<KeySource> {
  const envKey = getApolloCatalogApiKey()
  if (envKey) {
    yield {
      key: envKey,
      integrationId: null,
      limit: APOLLO_VALIDATION_BATCH,
    }
    return
  }
  const integrations =
    await WorkspaceIntegrationRepository.listValidByKind('APOLLO')
  if (!integrations.ok) return
  for (const integration of rotate(integrations.value, now)) {
    const token = await decryptSdIntegrationToken(integration)
    if (!token.ok) continue
    yield {
      key: token.value,
      integrationId: integration.id,
      limit: APOLLO_VALIDATION_PER_WORKSPACE_KEY,
    }
  }
}

/** Remembers a rejected workspace key (the app's own mechanism). */
async function flagInvalid(source: KeySource, code: string): Promise<void> {
  if (!source.integrationId || code !== 'CRM_APOLLO_INVALID_KEY') return
  await WorkspaceIntegrationRepository.markError(
    source.integrationId,
    'Chave rejeitada pela Apollo',
  )
}

export const ApolloKeywordValidationService = {
  /**
   * Counts the due keywords with `searchPeople` (0 credits, `totalEntries`
   * only), recording `lastCount`/`lastCountAt`; a keyword with 0 becomes
   * INACTIVE. Only the count search is used: never bulk_match or enrichment.
   * Nothing of the borrowed workspace is written to the catalog. A key that
   * hits 429/401/403 (or runs low on the minute window) is dropped for this
   * tick and the next one takes over. No key at all: no-op with a warning.
   * Low-specificity terms are set INACTIVE first, without any count.
   */
  async run(
    now: Date = new Date(),
  ): Promise<Result<KeywordValidationOutcome>> {
    // Low-specificity terms are never counted (no Apollo call): they go (or
    // stay) INACTIVE, so the resolve never suggests them. DISABLED is kept.
    const cleaned = await ApolloKeywordRepository.inactivateLowSpecificity()
    if (!cleaned.ok) {
      logger.warn(
        'apollo.keyword_validation.low_specificity_failed',
        logFields(
          { component: 'ApolloKeywordValidationService' },
          { code: cleaned.error.code },
        ),
      )
    }
    const due = await ApolloKeywordRepository.listForValidation(
      APOLLO_VALIDATION_BATCH,
      new Date(now.getTime() - APOLLO_VALIDATION_STALE_MS),
    )
    if (!due.ok) return due
    if (due.value.length === 0) return ok({ checked: 0, stopped: null })

    let checked = 0
    let keys = 0
    let lastEnd: KeyOutcome['end'] = 'done'
    for await (const source of keySources(now)) {
      keys += 1
      const pending = due.value.slice(checked)
      if (pending.length === 0) break
      const outcome = await countWithKey(
        source,
        pending.slice(0, source.limit),
        now,
      )
      if (!outcome.ok) return outcome
      checked += outcome.value.used
      lastEnd = outcome.value.end
      if (checked >= due.value.length) break
    }

    if (keys === 0) {
      logger.warn(
        'apollo.keyword_validation.no_key',
        logFields({ component: 'ApolloKeywordValidationService' }, {}),
      )
      return ok({ checked: 0, stopped: 'no_key' })
    }
    if (checked >= due.value.length) return ok({ checked, stopped: null })
    if (lastEnd === 'rate_limited') {
      return ok({ checked, stopped: 'rate_limited' })
    }
    if (lastEnd === 'rejected') return ok({ checked, stopped: 'key_rejected' })
    return ok({ checked, stopped: null })
  },
}

async function countWithKey(
  source: KeySource,
  keywords: ApolloKeyword[],
  now: Date,
): Promise<Result<KeyOutcome>> {
  let used = 0
  for (const keyword of keywords) {
    const counted = await ApolloClient.searchPeople(
      source.key,
      filtersFor(keyword.term),
      1,
      1,
    )
    if (!counted.ok) {
      const code = counted.error.code
      if (code === 'CRM_APOLLO_RATE_LIMITED') {
        return ok({ used, end: 'rate_limited' })
      }
      if (
        code === 'CRM_APOLLO_INVALID_KEY' ||
        code === 'CRM_APOLLO_FORBIDDEN'
      ) {
        await flagInvalid(source, code)
        return ok({ used, end: 'rejected' })
      }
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
    used += 1

    const minuteLeft = counted.value.rateLimit.minuteLeft
    if (
      minuteLeft !== null &&
      minuteLeft <= APOLLO_VALIDATION_MIN_MINUTE_LEFT
    ) {
      return ok({ used, end: 'rate_limited' })
    }
  }
  return ok({ used, end: 'done' })
}
