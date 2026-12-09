import { auditMutation } from '@/lib/axiom/audit'
import {
  crmCommunicationBlockExists,
  crmCommunicationBlockNotFound,
  validationError,
} from '@/src/errors'
import {
  blocksToCsv,
  parseBlockCsv,
} from '@/src/lib/crm-communication-block/csv'
import { emitCommunicationBlockEvent } from '@/src/lib/crm-communication-block/events'
import '@/src/lib/crm-communication-block/timeline-subscriber'
import { normalizeBlockValue } from '@/src/lib/crm-communication-block/normalize'
import { err, ok, type Result } from '@/src/lib/result'
import { toCrmCommunicationBlockDTO } from '@/src/mappers/crm-communication-block.mapper'
import {
  CrmCommunicationBlockRepository,
  type NewBlock,
} from '@/src/repositories/crm-communication-block.repository'
import type {
  CreateCrmCommunicationBlockDTO,
  ImportCrmCommunicationBlocksDTO,
  ListCrmCommunicationBlocksDTO,
  UnblockCrmCommunicationBlockDTO,
} from '@/src/schemas/crm-communication-block.schema'
import type {
  CrmCommunicationBlockCheckDTO,
  CrmCommunicationBlockDTO,
  CrmCommunicationBlockImportPreviewDTO,
  CrmCommunicationBlockListDTO,
} from '@/types/crm-communication-block'
import { assertModuleMember, assertModulePrivileged } from './authz'
import { recordCrmActivity } from './crm-activity-recorder'
import { CrmCommunicationBlockService } from './crm-communication-block.service'

const ENTITY = 'crm_communication_block'

async function canView(actorId: string, workspaceId: string) {
  return assertModuleMember(actorId, workspaceId, 'CRM')
}

/**
 * Manager-facing side of the blocklist: list, add, import, export, unblock.
 * Only OWNER/ADMIN write; any CRM member reads (and sees the badge).
 */
export const CrmCommunicationBlockAdminService = {
  async list(
    actorId: string,
    workspaceId: string,
    query: ListCrmCommunicationBlocksDTO,
  ): Promise<Result<CrmCommunicationBlockListDTO>> {
    const access = await canView(actorId, workspaceId)
    if (!access.ok) return access
    const found = await CrmCommunicationBlockRepository.list(workspaceId, {
      ...query,
      includeRemoved: query.includeRemoved === 'true',
    })
    if (!found.ok) return found
    return ok({
      items: found.value.rows.map(toCrmCommunicationBlockDTO),
      total: found.value.total,
      page: query.page,
      pageSize: query.pageSize,
    })
  },

  async create(
    actorId: string,
    workspaceId: string,
    dto: CreateCrmCommunicationBlockDTO,
  ): Promise<Result<CrmCommunicationBlockDTO>> {
    const access = await assertModulePrivileged(actorId, workspaceId, 'CRM')
    if (!access.ok) return access

    const value = normalizeBlockValue(dto.kind, dto.value)
    if (!value) return err(validationError('Valor inválido para o tipo'))
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null
    if (expiresAt && expiresAt <= new Date()) {
      return err(validationError('A expiração precisa ser no futuro'))
    }
    if (dto.kind === 'PHONE' && dto.channelScope === 'EMAIL') {
      return err(validationError('Telefone não tem canal de e-mail'))
    }
    if (dto.kind !== 'PHONE' && dto.channelScope === 'WHATSAPP') {
      return err(validationError('E-mail e domínio não têm canal WhatsApp'))
    }

    const closed = await CrmCommunicationBlockRepository.closeExpired(
      workspaceId,
      dto.kind,
      [value],
      new Date(),
    )
    if (!closed.ok) return closed
    const created = await CrmCommunicationBlockRepository.create({
      workspaceId,
      kind: dto.kind,
      value,
      channelScope: dto.channelScope,
      reason: dto.reason,
      note: dto.note ?? null,
      source: 'USER',
      createdById: actorId,
      expiresAt,
    })
    if (!created.ok) return created
    if (!created.value) return err(crmCommunicationBlockExists())

    await CrmCommunicationBlockService.invalidate(workspaceId)
    auditMutation({
      entity: ENTITY,
      action: 'create',
      actorId,
      targetId: created.value.id,
      meta: {
        workspaceId,
        kind: dto.kind,
        reason: dto.reason,
        channelScope: dto.channelScope,
      },
    })
    void recordCrmActivity({
      workspaceId,
      actorUserId: actorId,
      entity: 'communication_block',
      event: 'created',
      record: { id: created.value.id, name: dto.kind },
    })
    await emitCommunicationBlockEvent({
      workspaceId,
      action: 'blocked',
      actorId,
      blockId: created.value.id,
      kind: dto.kind,
      value,
      reason: dto.reason,
    })
    return ok(toCrmCommunicationBlockDTO(created.value))
  },

  /** Preview (`dryRun`) and commit share the counting, so they never differ. */
  async importCsv(
    actorId: string,
    workspaceId: string,
    dto: ImportCrmCommunicationBlocksDTO,
  ): Promise<
    Result<CrmCommunicationBlockImportPreviewDTO & { created: number | null }>
  > {
    const access = await assertModulePrivileged(actorId, workspaceId, 'CRM')
    if (!access.ok) return access

    const parsed = parseBlockCsv(dto.csv)
    const now = new Date()
    const existing = await CrmCommunicationBlockRepository.findActiveByTargets(
      workspaceId,
      parsed.rows.map((row) => ({ kind: row.kind, value: row.value })),
      now,
    )
    if (!existing.ok) return existing
    const taken = new Set(
      existing.value.map((row) => `${row.kind}|${row.value}|${row.scope}`),
    )
    const fresh = parsed.rows.filter(
      (row) => !taken.has(`${row.kind}|${row.value}|${row.channelScope}`),
    )
    const preview: CrmCommunicationBlockImportPreviewDTO = {
      valid: fresh.length,
      invalid: parsed.invalid.length,
      duplicatesInFile: parsed.duplicatesInFile,
      alreadyBlocked: parsed.rows.length - fresh.length,
      invalidRows: parsed.invalid.slice(0, 50),
    }
    if (dto.dryRun) return ok({ ...preview, created: null })

    const rows: NewBlock[] = fresh.map((row) => ({
      workspaceId,
      kind: row.kind,
      value: row.value,
      channelScope: row.channelScope,
      reason: row.reason,
      note: row.note,
      source: 'IMPORT',
      createdById: actorId,
      expiresAt: null,
    }))
    const created = await CrmCommunicationBlockRepository.createMany(rows)
    if (!created.ok) return created
    await CrmCommunicationBlockService.invalidate(workspaceId)
    auditMutation({
      entity: ENTITY,
      action: 'import',
      actorId,
      meta: {
        workspaceId,
        created: created.value,
        invalid: preview.invalid,
        alreadyBlocked: preview.alreadyBlocked,
      },
    })
    void recordCrmActivity({
      workspaceId,
      actorUserId: actorId,
      entity: 'communication_block',
      event: 'imported',
      record: { id: workspaceId, name: 'em lote' },
      fields: [`${created.value} registros`],
    })
    await emitCommunicationBlockEvent({
      workspaceId,
      action: 'imported',
      actorId,
      count: created.value,
    })
    return ok({ ...preview, created: created.value })
  },

  async exportCsv(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<string>> {
    const access = await canView(actorId, workspaceId)
    if (!access.ok) return access
    const rows = await CrmCommunicationBlockRepository.listAllActive(
      workspaceId,
      new Date(),
    )
    if (!rows.ok) return rows
    auditMutation({
      entity: ENTITY,
      action: 'export',
      actorId,
      meta: { workspaceId, rows: rows.value.length },
    })
    return ok(blocksToCsv(rows.value.map(toCrmCommunicationBlockDTO)))
  },

  /** Unblocking keeps the row (history): it only records who and why. */
  async unblock(
    actorId: string,
    workspaceId: string,
    blockId: string,
    dto: UnblockCrmCommunicationBlockDTO,
  ): Promise<Result<CrmCommunicationBlockDTO>> {
    const access = await assertModulePrivileged(actorId, workspaceId, 'CRM')
    if (!access.ok) return access

    const found = await CrmCommunicationBlockRepository.findById(
      workspaceId,
      blockId,
    )
    if (!found.ok) return found
    if (!found.value || found.value.removedAt) {
      return err(crmCommunicationBlockNotFound())
    }
    const removed = await CrmCommunicationBlockRepository.remove(
      workspaceId,
      blockId,
      { removedById: actorId, removedReason: dto.reason, now: new Date() },
    )
    if (!removed.ok) {
      return removed.error.code === 'RESOURCE_NOT_FOUND'
        ? err(crmCommunicationBlockNotFound())
        : removed
    }
    await CrmCommunicationBlockService.invalidate(workspaceId)
    auditMutation({
      entity: ENTITY,
      action: 'update',
      actorId,
      targetId: blockId,
      meta: { workspaceId, change: 'unblock', reason: dto.reason },
    })
    void recordCrmActivity({
      workspaceId,
      actorUserId: actorId,
      entity: 'communication_block',
      event: 'deleted',
      record: { id: blockId, name: found.value.kind },
    })
    await emitCommunicationBlockEvent({
      workspaceId,
      action: 'unblocked',
      actorId,
      blockId,
      kind: found.value.kind,
      value: found.value.value,
      reason: dto.reason,
    })
    return ok(toCrmCommunicationBlockDTO(removed.value))
  },

  /** Badge lookup for lead/contact/customer rows and manual-send previews. */
  async check(
    actorId: string,
    workspaceId: string,
    input: { email?: string | null; phone?: string | null },
  ): Promise<Result<CrmCommunicationBlockCheckDTO>> {
    const access = await canView(actorId, workspaceId)
    if (!access.ok) return access
    const [email, phone] = await Promise.all([
      input.email
        ? CrmCommunicationBlockService.isBlocked(workspaceId, {
            email: input.email,
            channel: 'EMAIL',
          })
        : ok(null),
      input.phone
        ? CrmCommunicationBlockService.isBlocked(workspaceId, {
            phone: input.phone,
            channel: 'WHATSAPP',
          })
        : ok(null),
    ])
    if (!email.ok) return email
    if (!phone.ok) return phone
    return ok({ blockedEmail: email.value, blockedPhone: phone.value })
  },

  /**
   * Which of these rows (by key) are blocked on any channel, for list badges
   * in one request. Reads only, any CRM member.
   */
  async checkMany(
    actorId: string,
    workspaceId: string,
    items: { key: string; email?: string | null; phone?: string | null }[],
  ): Promise<Result<Record<string, CrmCommunicationBlockCheckDTO>>> {
    const access = await canView(actorId, workspaceId)
    if (!access.ok) return access
    const [emails, phones] = await Promise.all([
      CrmCommunicationBlockService.filterBlocked(workspaceId, items, {
        channel: 'EMAIL',
      }),
      CrmCommunicationBlockService.filterBlocked(workspaceId, items, {
        channel: 'WHATSAPP',
      }),
    ])
    if (!emails.ok) return emails
    if (!phones.ok) return phones
    const result: Record<string, CrmCommunicationBlockCheckDTO> = {}
    for (const item of items) {
      const blockedEmail = emails.value.get(item.key) ?? null
      const blockedPhone = phones.value.get(item.key) ?? null
      if (blockedEmail || blockedPhone) {
        result[item.key] = { blockedEmail, blockedPhone }
      }
    }
    return ok(result)
  },
}
