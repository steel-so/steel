import type {
  CrmCommunicationBlock,
  CrmCommunicationBlockKind,
  CrmCommunicationBlockReason,
  CrmCommunicationBlockScope,
  CrmCommunicationBlockSource,
  Prisma,
} from '@prisma/client'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { notFound } from '../errors'
import { dbError } from './db-error'

export interface BlockLookup {
  emails: string[]
  domains: string[]
  phones: string[]
}

export interface NewBlock {
  workspaceId: string
  kind: CrmCommunicationBlockKind
  value: string
  channelScope: CrmCommunicationBlockScope
  reason: CrmCommunicationBlockReason
  note: string | null
  source: CrmCommunicationBlockSource
  createdById: string | null
  expiresAt: Date | null
}

export interface BlockListFilter {
  search?: string
  kind?: CrmCommunicationBlockKind
  reason?: CrmCommunicationBlockReason
  source?: CrmCommunicationBlockSource
  includeRemoved: boolean
  page: number
  pageSize: number
}

function activeWhere(workspaceId: string, now: Date) {
  return {
    workspaceId,
    removedAt: null,
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
  } satisfies Prisma.CrmCommunicationBlockWhereInput
}

export const CrmCommunicationBlockRepository = {
  /** Active blocks matching any of the lookup values: one indexed query. */
  async findActiveMatches(
    workspaceId: string,
    lookup: BlockLookup,
    now: Date,
  ): Promise<Result<CrmCommunicationBlock[]>> {
    const targets: Prisma.CrmCommunicationBlockWhereInput[] = []
    if (lookup.emails.length > 0) {
      targets.push({ kind: 'EMAIL', value: { in: lookup.emails } })
    }
    if (lookup.domains.length > 0) {
      targets.push({ kind: 'DOMAIN', value: { in: lookup.domains } })
    }
    if (lookup.phones.length > 0) {
      targets.push({ kind: 'PHONE', value: { in: lookup.phones } })
    }
    if (targets.length === 0) return ok([])
    try {
      return ok(
        await prisma.crmCommunicationBlock.findMany({
          where: { ...activeWhere(workspaceId, now), AND: [{ OR: targets }] },
        }),
      )
    } catch (error) {
      return err(dbError('Failed to read communication blocks', error))
    }
  },

  /** Legacy e-mail opt-outs (campaigns, newsletters unsubscribe link). */
  async findLegacyEmailOptOuts(
    workspaceId: string,
    emails: string[],
  ): Promise<Result<string[]>> {
    if (emails.length === 0) return ok([])
    try {
      const rows = await prisma.crmEmailOptOut.findMany({
        where: { workspaceId, email: { in: emails } },
        select: { email: true },
      })
      return ok(rows.map((row) => row.email.trim().toLowerCase()))
    } catch (error) {
      return err(dbError('Failed to read CRM e-mail opt-outs', error))
    }
  },

  /** Legacy WhatsApp opt-outs (SAIR/PARAR on a broadcast). */
  async findLegacyWhatsAppOptOuts(
    workspaceId: string,
    waIds: string[],
  ): Promise<Result<string[]>> {
    if (waIds.length === 0) return ok([])
    try {
      const rows = await prisma.whatsAppContact.findMany({
        where: {
          workspaceId,
          waId: { in: waIds },
          broadcastOptedOutAt: { not: null },
        },
        select: { waId: true },
      })
      return ok(rows.map((row) => row.waId))
    } catch (error) {
      return err(dbError('Failed to read WhatsApp opt-outs', error))
    }
  },

  async list(
    workspaceId: string,
    filter: BlockListFilter,
  ): Promise<Result<{ rows: CrmCommunicationBlock[]; total: number }>> {
    const where: Prisma.CrmCommunicationBlockWhereInput = {
      workspaceId,
      ...(filter.includeRemoved ? {} : { removedAt: null }),
      ...(filter.kind ? { kind: filter.kind } : {}),
      ...(filter.reason ? { reason: filter.reason } : {}),
      ...(filter.source ? { source: filter.source } : {}),
      ...(filter.search
        ? {
            OR: [
              { value: { contains: filter.search.toLowerCase() } },
              { note: { contains: filter.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    }
    try {
      const [rows, total] = await Promise.all([
        prisma.crmCommunicationBlock.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (filter.page - 1) * filter.pageSize,
          take: filter.pageSize,
        }),
        prisma.crmCommunicationBlock.count({ where }),
      ])
      return ok({ rows, total })
    } catch (error) {
      return err(dbError('Failed to list communication blocks', error))
    }
  },

  async listAllActive(
    workspaceId: string,
    now: Date,
  ): Promise<Result<CrmCommunicationBlock[]>> {
    try {
      return ok(
        await prisma.crmCommunicationBlock.findMany({
          where: activeWhere(workspaceId, now),
          orderBy: { createdAt: 'desc' },
        }),
      )
    } catch (error) {
      return err(dbError('Failed to export communication blocks', error))
    }
  },

  async findById(
    workspaceId: string,
    id: string,
  ): Promise<Result<CrmCommunicationBlock | null>> {
    try {
      return ok(
        await prisma.crmCommunicationBlock.findFirst({
          where: { id, workspaceId },
        }),
      )
    } catch (error) {
      return err(dbError('Failed to read communication block', error))
    }
  },

  /** Rows past `expiresAt` still hold the unique slot: close them first. */
  async closeExpired(
    workspaceId: string,
    kind: CrmCommunicationBlockKind,
    values: string[],
    now: Date,
  ): Promise<Result<number>> {
    try {
      const closed = await prisma.crmCommunicationBlock.updateMany({
        where: {
          workspaceId,
          kind,
          value: { in: values },
          removedAt: null,
          expiresAt: { lte: now },
        },
        data: { removedAt: now, removedReason: 'Expirado' },
      })
      return ok(closed.count)
    } catch (error) {
      return err(dbError('Failed to close expired blocks', error))
    }
  },

  /** `null` when an active block of the same target already exists. */
  async create(
    input: NewBlock,
  ): Promise<Result<CrmCommunicationBlock | null>> {
    try {
      return ok(await prisma.crmCommunicationBlock.create({ data: input }))
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') return ok(null)
      return err(dbError('Failed to create communication block', error))
    }
  },

  /** Returns how many rows were really inserted (duplicates are skipped). */
  async createMany(inputs: NewBlock[]): Promise<Result<number>> {
    try {
      const created = await prisma.crmCommunicationBlock.createMany({
        data: inputs,
        skipDuplicates: true,
      })
      return ok(created.count)
    } catch (error) {
      return err(dbError('Failed to import communication blocks', error))
    }
  },

  async findActiveByTargets(
    workspaceId: string,
    targets: { kind: CrmCommunicationBlockKind; value: string }[],
    now: Date,
  ): Promise<Result<{ kind: string; value: string; scope: string }[]>> {
    if (targets.length === 0) return ok([])
    try {
      const rows = await prisma.crmCommunicationBlock.findMany({
        where: {
          ...activeWhere(workspaceId, now),
          AND: [
            {
              OR: targets.map((target) => ({
                kind: target.kind,
                value: target.value,
              })),
            },
          ],
        },
        select: { kind: true, value: true, channelScope: true },
      })
      return ok(
        rows.map((row) => ({
          kind: row.kind,
          value: row.value,
          scope: row.channelScope,
        })),
      )
    } catch (error) {
      return err(dbError('Failed to read communication blocks', error))
    }
  },

  async remove(
    workspaceId: string,
    id: string,
    input: { removedById: string; removedReason: string; now: Date },
  ): Promise<Result<CrmCommunicationBlock>> {
    try {
      const updated = await prisma.crmCommunicationBlock.updateMany({
        where: { id, workspaceId, removedAt: null },
        data: {
          removedAt: input.now,
          removedById: input.removedById,
          removedReason: input.removedReason,
        },
      })
      if (updated.count === 0) return err(notFound('CrmCommunicationBlock'))
      const row = await prisma.crmCommunicationBlock.findUnique({
        where: { id },
      })
      return row ? ok(row) : err(notFound('CrmCommunicationBlock'))
    } catch (error) {
      return err(dbError('Failed to remove communication block', error))
    }
  },
}
