import type { CrmCommunicationBlock } from '@prisma/client'
import type { CrmCommunicationBlockDTO } from '@/types/crm-communication-block'

export function toCrmCommunicationBlockDTO(
  row: CrmCommunicationBlock,
): CrmCommunicationBlockDTO {
  return {
    id: row.id,
    kind: row.kind,
    value: row.value,
    channelScope: row.channelScope,
    reason: row.reason,
    note: row.note,
    source: row.source,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
    removedAt: row.removedAt?.toISOString() ?? null,
    removedById: row.removedById,
    removedReason: row.removedReason,
  }
}
