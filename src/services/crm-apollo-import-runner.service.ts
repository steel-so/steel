import type { CrmApolloImport, Prisma } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { logFields } from '@/lib/axiom/log-fields'
import { logger } from '@/lib/axiom/logger'
import {
  APOLLO_BULK_MATCH_SIZE,
  APOLLO_LEAD_SOURCE,
  APOLLO_SOURCE,
  type ApolloPhoneOnlyPerson,
  isImportableEmailStatus,
} from '@/src/lib/integrations/apollo'
import {
  ApolloClient,
  type ApolloEnrichedPerson,
} from '@/src/lib/integrations/apollo-client'
import {
  apolloWebhookToken,
  buildApolloWebhookUrl,
  isApolloPhoneRevealAvailable,
} from '@/src/lib/integrations/apollo-webhook'
import { CrmApolloImportJob } from '@/src/lib/queue/jobs'
import { getCrmApolloImportQueue } from '@/src/lib/queue/queues'
import { ok, type Result } from '@/src/lib/result'
import { CrmApolloImportRepository } from '@/src/repositories/crm-apollo-import.repository'
import { CrmEmailOptOutRepository } from '@/src/repositories/crm-email-opt-out.repository'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmMailingListMemberRepository } from '@/src/repositories/crm-mailing-list.repository'
import { WorkspaceIntegrationRepository } from '@/src/repositories/workspace-integration.repository'
import { ApolloImportContactSchema } from '@/src/schemas/crm-apollo.schema'
import { ApolloHarvestService } from './apollo-harvest.service'
import { linkApolloLeadCompany } from './crm-apollo-company'
import { CrmApolloPhoneWebhookService } from './crm-apollo-phone-webhook.service'
import { CrmLeadService } from './crm-lead.service'
import { notifyCrmApolloImportDone } from './crm-notifications'
import { decryptSdIntegrationToken } from './sd-integration-credentials'

/**
 * Worker side of the Apollo import. Walks the picked people in batches of 10,
 * enriches them (`bulk_match`, ~1 credit each — SEARCH only; LIST contacts
 * already carry their e-mail) and feeds `CrmLeadService.intake` in quiet bulk
 * mode. Safe to run again after a pause: `cursor` marks the next person, and
 * a batch that already spent credits is never repeated.
 */

const DEFAULT_PAUSE_MS = 60_000
/** Consecutive failed Apollo calls before the run gives up. */
const MAX_CONSECUTIVE_FAILURES = 3

/** A person normalized from either source (enrichment or saved contact). */
interface ImportCandidate {
  externalId: string
  name: string
  email: string | null
  emailStatus: string | null
  title: string | null
  company: string | null
  city: string | null
  linkedin: string | null
}

type Outcome = 'created' | 'skipped' | 'failed'

type SkipReasons = Record<string, number>

function bump(reasons: SkipReasons, reason: string, by = 1): void {
  reasons[reason] = (reasons[reason] ?? 0) + by
}

export type RunImportOutcome = {
  state: 'DONE' | 'FAILED' | 'PAUSED_RATE_LIMIT' | 'IGNORED'
}

function clip(
  value: string | null | undefined,
  max: number,
): string | undefined {
  const text = value?.trim()
  return text ? text.slice(0, max) : undefined
}

function fromEnriched(person: ApolloEnrichedPerson): ImportCandidate {
  return {
    externalId: person.id,
    name: person.name,
    email: person.email,
    emailStatus: person.emailStatus,
    title: person.title,
    company: person.organizationName,
    city: [person.city, person.state].filter(Boolean).join(', ') || null,
    linkedin: person.linkedinUrl,
  }
}

function fromContacts(raw: unknown): ImportCandidate[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((entry) => {
    const parsed = ApolloImportContactSchema.safeParse(entry)
    if (!parsed.success) return []
    const c = parsed.data
    return [
      {
        externalId: c.personId ?? c.id,
        name: c.name,
        email: c.email ?? null,
        emailStatus: c.emailStatus ?? null,
        title: c.title ?? null,
        company: c.organizationName ?? null,
        city: c.city ?? null,
        linkedin: c.linkedinUrl ?? null,
      },
    ]
  })
}

function phoneOnlyFromRow(
  row: CrmApolloImport,
): Map<string, ApolloPhoneOnlyPerson> {
  const map = new Map<string, ApolloPhoneOnlyPerson>()
  if (!Array.isArray(row.phoneOnlyPeople)) return map
  for (const entry of row.phoneOnlyPeople as unknown as ApolloPhoneOnlyPerson[]) {
    if (entry?.id) map.set(entry.id, entry)
  }
  return map
}

function leadName(candidate: ImportCandidate, email: string): string {
  return clip(candidate.name, 200) ?? email.split('@')[0]
}

async function enqueueRun(importId: string, delayMs: number): Promise<void> {
  await getCrmApolloImportQueue().add(
    CrmApolloImportJob.Run,
    { importId },
    delayMs > 0 ? { delay: delayMs } : undefined,
  )
}

async function finish(
  row: CrmApolloImport,
  status: 'DONE' | 'FAILED',
  error?: string,
): Promise<RunImportOutcome> {
  const updated = await CrmApolloImportRepository.setStatus(row.id, status, {
    error: error ?? null,
    finishedAt: new Date(),
  })
  const final = updated.ok ? updated.value : row
  auditMutation({
    entity: 'crm_apollo_import',
    action: 'update',
    actorId: null,
    targetId: row.id,
    outcome: status === 'DONE' ? 'success' : 'failure',
    reason: error,
    meta: {
      workspaceId: row.workspaceId,
      created: final.createdCount,
      skipped: final.skippedCount,
      failed: final.failedCount,
      credits: final.creditsConsumed,
    },
  })
  if (status === 'DONE') {
    await notifyCrmApolloImportDone({
      workspaceId: row.workspaceId,
      importId: row.id,
      recipientId: row.createdById,
      created: final.createdCount,
      skipped: final.skippedCount,
      failed: final.failedCount,
    })
  }
  return { state: status }
}

export const CrmApolloImportRunner = {
  async run(importId: string): Promise<Result<RunImportOutcome>> {
    const loaded = await CrmApolloImportRepository.findByIdForWorker(importId)
    if (!loaded.ok) return loaded
    const row = loaded.value
    if (row.status === 'DONE' || row.status === 'FAILED') {
      return ok({ state: 'IGNORED' })
    }

    const running = await CrmApolloImportRepository.setStatus(
      row.id,
      'RUNNING',
      { startedAt: row.startedAt ?? new Date(), error: null },
    )
    if (!running.ok) return running

    // Opt-outs are read once: LGPD list of the workspace.
    const optOuts = await CrmEmailOptOutRepository.indexByWorkspace(
      row.workspaceId,
    )
    if (!optOuts.ok) return optOuts

    // Phones are only asked for when Apollo can call back over HTTPS.
    const webhookUrl =
      row.revealPhones && isApolloPhoneRevealAvailable()
        ? buildApolloWebhookUrl(apolloWebhookToken(row.id))
        : undefined
    const phoneOnly = phoneOnlyFromRow(row)

    let key: string | null = null
    let integrationId: string | null = null
    if (row.source === 'SEARCH' || webhookUrl) {
      const integration = await WorkspaceIntegrationRepository.findByKind(
        row.workspaceId,
        'APOLLO',
      )
      if (!integration.ok) return integration
      const token = integration.value
        ? await decryptSdIntegrationToken(integration.value)
        : null
      if (!integration.value || !token?.ok) {
        return ok(
          await finish(
            row,
            'FAILED',
            'A Apollo foi desconectada durante a importação',
          ),
        )
      }
      key = token.value
      integrationId = integration.value.id
    }

    const contacts = row.source === 'LIST' ? fromContacts(row.contacts) : []
    const total =
      row.source === 'SEARCH' ? row.apolloIds.length : contacts.length
    let cursor = row.cursor
    let consecutiveFailures = 0
    // Apollo request ids of this run's phone reveals, read back at the end.
    const phoneRequestIds: string[] = []

    while (cursor < total) {
      const end = Math.min(cursor + APOLLO_BULK_MATCH_SIZE, total)
      let batch: ImportCandidate[]
      let missing = 0
      let credits = 0
      let phonesRequested = 0
      let minuteLeft: number | null = null
      let batchRequestId: string | null = null

      const ids =
        row.source === 'SEARCH'
          ? row.apolloIds.slice(cursor, end)
          : contacts.slice(cursor, end).map((c) => c.externalId)
      // People that already are leads are never sent to Apollo (no credit).
      const enrichable = !!key && (row.source === 'SEARCH' || !!webhookUrl)
      const existing = enrichable
        ? await findExistingLeads(row, ids)
        : new Set<string>()
      const toMatch = ids.filter((id) => !existing.has(id))
      // They were not enriched, so their address comes from the lead itself.
      if (row.source === 'SEARCH' && existing.size > 0) {
        await addExistingLeadsToList(row, [...existing], optOuts.value.emails)
      }
      // A LIST contact is skipped later by processBatch; SEARCH ids never get
      // a candidate, so they are counted here.
      const preSkipped =
        row.source === 'SEARCH' ? ids.length - toMatch.length : 0
      const preReasons: SkipReasons = {}
      if (preSkipped > 0) bump(preReasons, 'already_imported', preSkipped)
      // SEARCH always enriches; a saved LIST only to reveal phones.
      if (key && enrichable && toMatch.length > 0) {
        const matched = await ApolloClient.bulkMatch(key, toMatch, {
          webhookUrl,
        })
        if (!matched.ok) {
          const code = matched.error.code
          if (code === 'CRM_APOLLO_RATE_LIMITED') {
            return ok(await pause(row, matched.error.details))
          }
          if (
            code === 'CRM_APOLLO_INVALID_KEY' ||
            code === 'CRM_APOLLO_FORBIDDEN'
          ) {
            if (integrationId) {
              await WorkspaceIntegrationRepository.markError(
                integrationId,
                matched.error.message,
              )
            }
            return ok(await finish(row, 'FAILED', matched.error.message))
          }
          if (row.source === 'SEARCH') {
            consecutiveFailures += 1
            await CrmApolloImportRepository.addProgress(row.id, {
              created: 0,
              skipped: preSkipped,
              failed: toMatch.length,
              skipReasons: preSkipped > 0 ? preReasons : undefined,
              credits: 0,
              cursor: end,
            })
            cursor = end
            if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
              return ok(await finish(row, 'FAILED', matched.error.message))
            }
            continue
          }
          // LIST: the e-mails are already in hand; only the phones are lost.
          logger.warn(
            'crm.apollo.phone_reveal_failed',
            logFields(
              {
                component: 'CrmApolloImportRunner',
                workspaceId: row.workspaceId,
              },
              { importId: row.id, code },
            ),
          )
          batch = contacts.slice(cursor, end)
        } else {
          consecutiveFailures = 0
          credits = matched.value.data.creditsConsumed
          minuteLeft = matched.value.rateLimit.minuteLeft
          if (webhookUrl) {
            phonesRequested = matched.value.data.matches.filter(Boolean).length
            batchRequestId = matched.value.data.requestId
          }
          // Free of extra calls: the paid answer already carries them.
          await ApolloHarvestService.recordFromEnriched(
            matched.value.data.matches.flatMap((m) => (m ? [m] : [])),
          )
          if (row.source === 'SEARCH') {
            batch = matched.value.data.matches.flatMap((m) =>
              m ? [fromEnriched(m)] : [],
            )
            missing = toMatch.length - batch.length
          } else {
            batch = contacts.slice(cursor, end)
          }
        }
      } else {
        // Nothing to enrich: a SEARCH batch of existing leads, or a LIST.
        batch = row.source === 'SEARCH' ? [] : contacts.slice(cursor, end)
      }

      const progress = await processBatch(
        row,
        batch,
        optOuts.value.emails,
        webhookUrl ? phoneOnly : null,
      )
      const reasons: SkipReasons = { ...progress.skipReasons }
      if (missing) bump(reasons, 'not_found', missing)
      if (preSkipped) bump(reasons, 'already_imported', preSkipped)
      await CrmApolloImportRepository.addProgress(row.id, {
        created: progress.created,
        skipped: progress.skipped + missing + preSkipped,
        failed: progress.failed,
        skipReasons: reasons,
        credits,
        cursor: end,
        phonesRequested,
        phoneOnlyPeople: webhookUrl
          ? ([...phoneOnly.values()] as unknown as Prisma.InputJsonValue)
          : undefined,
      })
      cursor = end
      if (batchRequestId) phoneRequestIds.push(batchRequestId)

      // Plan-agnostic throttling: the window is read from the headers.
      if (minuteLeft !== null && minuteLeft <= 0 && cursor < total) {
        return ok(await pause(row, undefined))
      }
    }

    if (key && phoneRequestIds.length > 0) {
      await reconcilePhones(row.id, key, phoneRequestIds)
    }

    return ok(await finish(row, 'DONE'))
  },
}

/** First read soon after the batch: Apollo answers already-revealed people fast. */
const PHONE_POLL_FIRST_MS = 4_000
const PHONE_POLL_INTERVAL_MS = 5_000
/** Hard cap so the whole import (leads + phones) stays under ~2 minutes. */
const PHONE_POLL_BUDGET_MS = 100_000

/**
 * Reads each batch's phone result straight from Apollo
 * (`webhook_result/{id}`) and applies it. The webhook can arrive before the
 * leads exist or never arrive; this does not depend on it, and applying both
 * is harmless (numbers already on the lead are skipped).
 */
async function reconcilePhones(
  importId: string,
  key: string,
  requestIds: string[],
): Promise<void> {
  const pending = new Set(requestIds)
  const misses = new Map<string, number>()
  const deadline = Date.now() + PHONE_POLL_BUDGET_MS
  let wait = PHONE_POLL_FIRST_MS

  while (pending.size > 0 && Date.now() + wait <= deadline) {
    await new Promise((resolve) => setTimeout(resolve, wait))
    wait = PHONE_POLL_INTERVAL_MS

    for (const requestId of [...pending]) {
      const result = await ApolloClient.webhookResult(key, requestId)
      if (!result.ok) {
        // Rate limited: stop reading, the webhook is still the safety net.
        if (result.error.code === 'CRM_APOLLO_RATE_LIMITED') return
        const failed = (misses.get(requestId) ?? 0) + 1
        misses.set(requestId, failed)
        if (failed >= 3) pending.delete(requestId)
        continue
      }
      if (!result.value.data.ready) continue

      const fresh = await CrmApolloImportRepository.findByIdForWorker(importId)
      if (fresh.ok) {
        await CrmApolloPhoneWebhookService.apply(fresh.value, {
          people: result.value.data.people,
          credits: result.value.data.creditsConsumed,
        })
      }
      pending.delete(requestId)
    }
  }

  if (pending.size > 0) {
    logger.warn(
      'crm.apollo.phone_poll_timeout',
      logFields(
        { component: 'CrmApolloImportRunner' },
        { importId, pending: pending.size },
      ),
    )
  }
}

/** Marks the run as paused and wakes it after Apollo's `retry-after`. */
async function pause(
  row: CrmApolloImport,
  details: unknown,
): Promise<RunImportOutcome> {
  const seconds =
    details && typeof details === 'object' && 'retryAfterSeconds' in details
      ? Number((details as { retryAfterSeconds: unknown }).retryAfterSeconds)
      : Number.NaN
  const delay =
    Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : DEFAULT_PAUSE_MS
  await CrmApolloImportRepository.setStatus(row.id, 'PAUSED_RATE_LIMIT')
  await enqueueRun(row.id, delay)
  logger.info(
    'crm.apollo.import_paused',
    logFields(
      { component: 'CrmApolloImportRunner', workspaceId: row.workspaceId },
      { importId: row.id, delayMs: delay },
    ),
  )
  return { state: 'PAUSED_RATE_LIMIT' }
}

/**
 * Which of these Apollo ids already are leads of the workspace. A failed
 * lookup answers "none", so the run enriches like before and only logs.
 */
async function findExistingLeads(
  row: CrmApolloImport,
  ids: string[],
): Promise<Set<string>> {
  const found = await CrmLeadRepository.findExistingExternalIds(
    row.workspaceId,
    APOLLO_SOURCE,
    ids,
  )
  if (found.ok) return found.value
  logger.warn(
    'crm.apollo.existing_lookup_failed',
    logFields(
      { component: 'CrmApolloImportRunner', workspaceId: row.workspaceId },
      { importId: row.id, code: found.error.code },
    ),
  )
  return new Set()
}

/**
 * Puts the leads that already exist on the run's destination list, reading
 * the address from the lead (no Apollo call, no credit). Opted-out addresses
 * stay out, like in the normal flow; a failure only logs.
 */
async function addExistingLeadsToList(
  row: CrmApolloImport,
  externalIds: string[],
  optedOut: Set<string>,
): Promise<void> {
  if (!row.mailingListId) return
  const leads = await CrmLeadRepository.findEmailsByExternalIds(
    row.workspaceId,
    APOLLO_SOURCE,
    externalIds,
  )
  if (!leads.ok) {
    logger.warn(
      'crm.apollo.existing_emails_failed',
      logFields(
        { component: 'CrmApolloImportRunner', workspaceId: row.workspaceId },
        { importId: row.id, code: leads.error.code },
      ),
    )
    return
  }
  const members: Array<{ email: string; name?: string }> = []
  for (const lead of leads.value.values()) {
    const email = lead.emails
      .map((value) => value.trim().toLowerCase())
      .find((value) => value && !optedOut.has(value))
    if (email) members.push({ email, name: clip(lead.name, 200) })
  }
  if (members.length === 0) return
  const added = await CrmMailingListMemberRepository.addMany(
    row.mailingListId,
    members,
  )
  if (!added.ok) {
    logger.warn(
      'crm.apollo.mailing_list_add_failed',
      logFields(
        { component: 'CrmApolloImportRunner', workspaceId: row.workspaceId },
        { importId: row.id, code: added.error.code },
      ),
    )
  }
}

async function processBatch(
  row: CrmApolloImport,
  batch: ImportCandidate[],
  optedOut: Set<string>,
  phoneOnly: Map<string, ApolloPhoneOnlyPerson> | null,
): Promise<{
  created: number
  skipped: number
  failed: number
  skipReasons: SkipReasons
}> {
  const tally = { created: 0, skipped: 0, failed: 0 }
  const skipReasons: SkipReasons = {}
  const known = await CrmLeadRepository.findExistingExternalIds(
    row.workspaceId,
    APOLLO_SOURCE,
    batch.map((c) => c.externalId),
  )
  const alreadyImported = known.ok ? known.value : new Set<string>()
  const listMembers: Array<{ email: string; name?: string }> = []

  for (const candidate of batch) {
    const outcome = await importOne(
      row,
      candidate,
      optedOut,
      alreadyImported,
      listMembers,
      phoneOnly,
      skipReasons,
    )
    tally[outcome] += 1
  }

  if (row.mailingListId && listMembers.length > 0) {
    const added = await CrmMailingListMemberRepository.addMany(
      row.mailingListId,
      listMembers,
    )
    if (!added.ok) {
      logger.warn(
        'crm.apollo.mailing_list_add_failed',
        logFields(
          { component: 'CrmApolloImportRunner', workspaceId: row.workspaceId },
          { importId: row.id, code: added.error.code },
        ),
      )
    }
  }
  return { ...tally, skipReasons }
}

async function importOne(
  row: CrmApolloImport,
  candidate: ImportCandidate,
  optedOut: Set<string>,
  alreadyImported: Set<string>,
  listMembers: Array<{ email: string; name?: string }>,
  phoneOnly: Map<string, ApolloPhoneOnlyPerson> | null,
  reasons: SkipReasons,
): Promise<Outcome> {
  const email = candidate.email?.trim().toLowerCase() ?? null
  if (row.contactMode === 'PHONE' && phoneOnly) {
    if (alreadyImported.has(candidate.externalId)) {
      bump(reasons, 'already_imported')
      return 'skipped'
    }
    const usableEmail =
      email && isImportableEmailStatus(candidate.emailStatus) ? email : null
    if (usableEmail && optedOut.has(usableEmail)) {
      bump(reasons, 'opted_out')
      return 'skipped'
    }
    bump(reasons, 'no_phone_yet')
    phoneOnly.set(candidate.externalId, {
      id: candidate.externalId,
      name: candidate.name,
      title: candidate.title,
      company: candidate.company,
      city: candidate.city,
      linkedin: candidate.linkedin,
      email: usableEmail,
    })
    return 'skipped'
  }
  if (!email || !isImportableEmailStatus(candidate.emailStatus)) {
    // No usable e-mail: with phones requested the lead is only created if the
    // webhook brings a number (then through intake, phone only).
    if (phoneOnly && !alreadyImported.has(candidate.externalId)) {
      bump(reasons, 'no_phone_yet')
      phoneOnly.set(candidate.externalId, {
        id: candidate.externalId,
        name: candidate.name,
        title: candidate.title,
        company: candidate.company,
        city: candidate.city,
        linkedin: candidate.linkedin,
      })
    }
    if (!phoneOnly || alreadyImported.has(candidate.externalId)) {
      bump(
        reasons,
        alreadyImported.has(candidate.externalId)
          ? 'already_imported'
          : 'no_email',
      )
    }
    return 'skipped'
  }
  if (optedOut.has(email)) {
    bump(reasons, 'opted_out')
    return 'skipped'
  }

  const name = leadName(candidate, email)
  // The address is wanted in the list even when the lead already existed.
  listMembers.push({ email, name })
  if (alreadyImported.has(candidate.externalId)) {
    bump(reasons, 'already_imported')
    return 'skipped'
  }

  const intake = await CrmLeadService.intake(
    row.workspaceId,
    {
      kind: 'system',
      createdById: row.createdById,
      via: 'apollo',
      refId: row.id,
    },
    {
      name,
      emails: [email],
      company: clip(candidate.company, 200),
      jobTitle: clip(candidate.title, 150),
      city: clip(candidate.city, 100),
      linkedin: clip(candidate.linkedin, 300),
      source: APOLLO_LEAD_SOURCE,
    },
    {
      quiet: true,
      external: { source: APOLLO_SOURCE, id: candidate.externalId },
    },
  )
  if (!intake.ok) {
    logger.warn(
      'crm.apollo.lead_intake_failed',
      logFields(
        { component: 'CrmApolloImportRunner', workspaceId: row.workspaceId },
        { importId: row.id, code: intake.error.code },
      ),
    )
    return 'failed'
  }
  if (!intake.value.created) {
    bump(reasons, 'duplicate_lead')
    return 'skipped'
  }
  await linkApolloLeadCompany({
    workspaceId: row.workspaceId,
    createdById: row.createdById,
    leadId: intake.value.lead.id,
    companyName: candidate.company,
  })
  return 'created'
}
