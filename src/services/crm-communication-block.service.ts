import type { CrmCommunicationBlock } from '@prisma/client'
import { logger } from '@/lib/axiom/logger'
import {
  CrmCommunicationBlockAnswerCache,
  CrmCommunicationBlockVersion,
} from '@/src/cache/crm-communication-block.cache'
import { crmCommunicationBlocked } from '@/src/errors'
import {
  type BlockChannel,
  emailDomain,
  normalizeEmail,
  normalizePhone,
  phoneVariants,
  scopeCoversChannel,
} from '@/src/lib/crm-communication-block/normalize'
import { err, ok, type Result } from '@/src/lib/result'
import {
  type BlockLookup,
  CrmCommunicationBlockRepository,
  type NewBlock,
} from '@/src/repositories/crm-communication-block.repository'
import type { CrmCommunicationBlockMatchDTO } from '@/types/crm-communication-block'

const COMPONENT = 'CrmCommunicationBlockService'
const BATCH_CHUNK = 2000

export interface BlockTarget {
  email?: string | null
  phone?: string | null
  channel: BlockChannel
  /**
   * Also honor the older opt-outs (e-mail unsubscribe, WhatsApp SAIR). On for
   * marketing sends; off for conversational ones, where a contact that said
   * SAIR to broadcasts may still be answered.
   */
  legacyOptOut?: boolean
}

export interface BatchItem {
  key: string
  email?: string | null
  phone?: string | null
}

const KIND_RANK = { EMAIL: 0, PHONE: 0, DOMAIN: 1 } as const

function lookupOf(items: { email?: string | null; phone?: string | null }[]) {
  const emails = new Set<string>()
  const domains = new Set<string>()
  const phones = new Set<string>()
  for (const item of items) {
    const email = normalizeEmail(item.email)
    if (email) {
      emails.add(email)
      domains.add(emailDomain(email))
    }
    for (const variant of phoneVariants(item.phone)) phones.add(variant)
  }
  return {
    emails: [...emails],
    domains: [...domains],
    phones: [...phones],
  } satisfies BlockLookup
}

function toMatch(row: CrmCommunicationBlock): CrmCommunicationBlockMatchDTO {
  return {
    origin: 'blocklist',
    blockId: row.id,
    kind: row.kind,
    value: row.value,
    reason: row.reason,
  }
}

/**
 * Pure precedence: an exact e-mail/phone block beats a domain block, which
 * beats a legacy opt-out. Expired and out-of-scope blocks never match.
 */
export function resolveBlockMatch(
  item: { email?: string | null; phone?: string | null },
  channel: BlockChannel,
  blocks: CrmCommunicationBlock[],
  legacy: { emails: Set<string>; waIds: Set<string> },
  now: Date,
): CrmCommunicationBlockMatchDTO | null {
  const email = normalizeEmail(item.email)
  const domain = email ? emailDomain(email) : null
  const phones = new Set(phoneVariants(item.phone))

  const hits = blocks
    .filter((row) => {
      if (row.removedAt) return false
      if (row.expiresAt && row.expiresAt <= now) return false
      if (!scopeCoversChannel(row.channelScope, channel)) return false
      if (row.kind === 'EMAIL') return email !== null && row.value === email
      if (row.kind === 'DOMAIN') return domain !== null && row.value === domain
      return phones.has(row.value)
    })
    .sort((a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind])
  if (hits.length > 0) return toMatch(hits[0])

  if (channel === 'EMAIL' && email && legacy.emails.has(email)) {
    return {
      origin: 'legacy_opt_out',
      blockId: null,
      kind: 'EMAIL',
      value: email,
      reason: 'OPT_OUT',
    }
  }
  if (channel === 'WHATSAPP') {
    const waId = [...phones].find((phone) => legacy.waIds.has(phone))
    if (waId) {
      return {
        origin: 'legacy_opt_out',
        blockId: null,
        kind: 'PHONE',
        value: waId,
        reason: 'OPT_OUT',
      }
    }
  }
  return null
}

async function readLegacy(
  workspaceId: string,
  lookup: BlockLookup,
  channel: BlockChannel,
  enabled: boolean,
): Promise<Result<{ emails: Set<string>; waIds: Set<string> }>> {
  const empty = { emails: new Set<string>(), waIds: new Set<string>() }
  if (!enabled) return ok(empty)
  if (channel === 'EMAIL') {
    const emails = await CrmCommunicationBlockRepository.findLegacyEmailOptOuts(
      workspaceId,
      lookup.emails,
    )
    if (!emails.ok) return emails
    return ok({ ...empty, emails: new Set(emails.value) })
  }
  const waIds = await CrmCommunicationBlockRepository.findLegacyWhatsAppOptOuts(
    workspaceId,
    lookup.phones,
  )
  if (!waIds.ok) return waIds
  return ok({ ...empty, waIds: new Set(waIds.value) })
}

function cacheKey(
  workspaceId: string,
  version: number,
  target: BlockTarget,
): string {
  const email = normalizeEmail(target.email) ?? ''
  const phone = phoneVariants(target.phone)[0] ?? ''
  return `${workspaceId}:${version}:${target.channel}:${target.legacyOptOut === false ? 0 : 1}:${email}|${phone}`
}

/**
 * Central communication guard. Every send path asks it before reaching the
 * provider; a hit carries the reason so the caller can record why it skipped.
 * Blocking never deletes data: it only refuses outbound communication.
 */
export const CrmCommunicationBlockService = {
  /**
   * Is this contact blocked for `channel`? One cached lookup: a single
   * indexed query on the list plus, for marketing sends, the legacy opt-out
   * tables. `err` means the answer is unknown: refuse-minded callers should
   * treat it as blocked (see `assertNotBlocked`).
   */
  async isBlocked(
    workspaceId: string,
    target: BlockTarget,
  ): Promise<Result<CrmCommunicationBlockMatchDTO | null>> {
    const hasEmail = normalizeEmail(target.email) !== null
    if (!hasEmail && phoneVariants(target.phone).length === 0) return ok(null)
    const version = await CrmCommunicationBlockVersion.current(workspaceId)
    const key = cacheKey(workspaceId, version, target)
    const cached = await CrmCommunicationBlockAnswerCache.get(key)
    if (cached) return ok(cached.match)

    const filtered = await CrmCommunicationBlockService.filterBlocked(
      workspaceId,
      [{ key: 'target', email: target.email, phone: target.phone }],
      { channel: target.channel, legacyOptOut: target.legacyOptOut },
    )
    if (!filtered.ok) return filtered
    const match = filtered.value.get('target') ?? null
    await CrmCommunicationBlockAnswerCache.set(key, { match })
    return ok(match)
  },

  /**
   * Batch form for audiences: indexed `IN` queries, never one per contact.
   * Returns only the blocked items, by `key`.
   */
  async filterBlocked(
    workspaceId: string,
    items: BatchItem[],
    options: { channel: BlockChannel; legacyOptOut?: boolean },
  ): Promise<Result<Map<string, CrmCommunicationBlockMatchDTO>>> {
    const blocked = new Map<string, CrmCommunicationBlockMatchDTO>()
    const now = new Date()
    for (let start = 0; start < items.length; start += BATCH_CHUNK) {
      const chunk = items.slice(start, start + BATCH_CHUNK)
      const lookup = lookupOf(chunk)
      const blocks = await CrmCommunicationBlockRepository.findActiveMatches(
        workspaceId,
        lookup,
        now,
      )
      if (!blocks.ok) return blocks
      const legacy = await readLegacy(
        workspaceId,
        lookup,
        options.channel,
        options.legacyOptOut !== false,
      )
      if (!legacy.ok) return legacy
      for (const item of chunk) {
        const match = resolveBlockMatch(
          item,
          options.channel,
          blocks.value,
          legacy.value,
          now,
        )
        if (match) blocked.set(item.key, match)
      }
    }
    return ok(blocked)
  },

  /**
   * Audience form: the e-mails and waIds of `candidates` that sit on the
   * blocklist for each channel, as plain sets the pure audience builder can
   * read. Legacy opt-outs are left out on purpose: the audience already
   * counts them as `opted_out`.
   */
  async indexForAudience(
    workspaceId: string,
    candidates: { email?: string | null; phone?: string | null }[],
    channels: { email: boolean; whatsapp: boolean },
  ): Promise<Result<{ emails: Set<string>; waIds: Set<string> }>> {
    const index = { emails: new Set<string>(), waIds: new Set<string>() }
    if (channels.email) {
      const items = candidates.flatMap((candidate, at) =>
        normalizeEmail(candidate.email)
          ? [{ key: String(at), email: candidate.email }]
          : [],
      )
      const found = await CrmCommunicationBlockService.filterBlocked(
        workspaceId,
        items,
        { channel: 'EMAIL', legacyOptOut: false },
      )
      if (!found.ok) return found
      for (const key of found.value.keys()) {
        const email = normalizeEmail(candidates[Number(key)].email)
        if (email) index.emails.add(email)
      }
    }
    if (channels.whatsapp) {
      const items = candidates.flatMap((candidate, at) =>
        normalizePhone(candidate.phone)
          ? [{ key: String(at), phone: candidate.phone }]
          : [],
      )
      const found = await CrmCommunicationBlockService.filterBlocked(
        workspaceId,
        items,
        { channel: 'WHATSAPP', legacyOptOut: false },
      )
      if (!found.ok) return found
      for (const key of found.value.keys()) {
        const waId = normalizePhone(candidates[Number(key)].phone)
        if (waId) index.waIds.add(waId)
      }
    }
    return ok(index)
  },

  /**
   * Manual-send gate: refuses with the pt-BR error, and fails closed when
   * the lookup itself fails. Conversational, so legacy opt-outs are off.
   */
  async assertNotBlocked(
    workspaceId: string,
    target: BlockTarget,
  ): Promise<Result<void>> {
    const found = await CrmCommunicationBlockService.isBlocked(workspaceId, {
      ...target,
      legacyOptOut: target.legacyOptOut ?? false,
    })
    if (!found.ok) {
      logger.warn('crm.communication_block.lookup_failed', {
        component: COMPONENT,
        workspaceId,
        code: found.error.code,
      })
      return err(found.error)
    }
    return found.value ? err(crmCommunicationBlocked()) : ok(undefined)
  },

  /** Bumps the workspace version: every cached answer is dropped. */
  async invalidate(workspaceId: string): Promise<void> {
    await CrmCommunicationBlockVersion.bump(workspaceId)
  },

  /**
   * Hard bounce / complaint hook: records the block as `AUTO`. Never throws
   * and never fails the webhook that called it.
   */
  async autoBlock(
    workspaceId: string,
    input: {
      email: string
      reason: 'HARD_BOUNCE' | 'COMPLAINT' | 'OPT_OUT'
      note?: string
    },
  ): Promise<void> {
    const value = normalizeEmail(input.email)
    if (!value) return
    const row: NewBlock = {
      workspaceId,
      kind: 'EMAIL',
      value,
      channelScope: 'EMAIL',
      reason: input.reason,
      note: input.note ?? null,
      source: 'AUTO',
      createdById: null,
      expiresAt: null,
    }
    try {
      await CrmCommunicationBlockRepository.closeExpired(
        workspaceId,
        'EMAIL',
        [value],
        new Date(),
      )
      const created = await CrmCommunicationBlockRepository.create(row)
      if (created.ok && created.value) {
        await CrmCommunicationBlockService.invalidate(workspaceId)
      }
    } catch (error) {
      logger.warn('crm.communication_block.auto_failed', {
        component: COMPONENT,
        workspaceId,
        message: error instanceof Error ? error.message : String(error),
      })
    }
  },
}
