import type { DocumentStatus } from '@prisma/client'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

export interface PendingProposalCandidate {
  id: string
  workspaceId: string
  title: string
  ownerId: string
  status: DocumentStatus
  sentAt: Date
  /** `null` = the workspace never saved CRM settings. */
  proposalPendingDays: number | null
}

/** Sent or viewed proposals still waiting for the client's answer. */
export const CrmProposalPendingRepository = {
  /**
   * Proposals sent at or before `sentBefore`, keyset-paginated by id so the
   * scan never loads the whole table. Templates, drafts, answered, expired
   * and deleted documents are not candidates.
   */
  async listPending(input: {
    sentBefore: Date
    afterId?: string
    take: number
  }): Promise<Result<PendingProposalCandidate[]>> {
    try {
      const rows = await prisma.document.findMany({
        where: {
          kind: 'PROPOSAL',
          isTemplate: false,
          deletedAt: null,
          status: { in: ['SENT', 'VIEWED'] },
          sentAt: { not: null, lte: input.sentBefore },
          ...(input.afterId ? { id: { gt: input.afterId } } : {}),
        },
        orderBy: { id: 'asc' },
        take: input.take,
        select: {
          id: true,
          workspaceId: true,
          title: true,
          ownerId: true,
          status: true,
          sentAt: true,
          workspace: {
            select: {
              crmSettings: { select: { proposalPendingDays: true } },
            },
          },
        },
      })
      return ok(
        rows.flatMap((row) =>
          row.sentAt
            ? [
                {
                  id: row.id,
                  workspaceId: row.workspaceId,
                  title: row.title,
                  ownerId: row.ownerId,
                  status: row.status,
                  sentAt: row.sentAt,
                  proposalPendingDays:
                    row.workspace.crmSettings?.proposalPendingDays ?? null,
                },
              ]
            : [],
        ),
      )
    } catch (error) {
      return err(dbError('Failed to list pending proposals', error))
    }
  },
}
