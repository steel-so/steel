import { createId } from '@paralleldrive/cuid2'
import type { CrmCommunicationBlock } from '@prisma/client'

export function createFakeCrmCommunicationBlock(
  overrides?: Partial<CrmCommunicationBlock>,
): CrmCommunicationBlock {
  return {
    id: createId(),
    workspaceId: createId(),
    kind: 'EMAIL',
    value: 'fulano@empresa.com',
    channelScope: 'ALL',
    reason: 'MANUAL',
    note: null,
    source: 'USER',
    createdById: createId(),
    createdAt: new Date('2026-12-01T12:00:00Z'),
    expiresAt: null,
    removedAt: null,
    removedById: null,
    removedReason: null,
    ...overrides,
  }
}
