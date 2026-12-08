import type { CrmLeadStage, CrmLeadStageEvent, Prisma } from '@prisma/client'
import { crmLeadStageEventNotFound } from '@/src/errors'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

/** What the lead looked like before a stage move, enough to undo it. */
export const LEAD_SNAPSHOT_FIELDS = [
  'stage',
  'closeResult',
  'closedAt',
  'contractSignedAt',
  'billingType',
  'closedAmount',
  'lostReason',
  'lostNote',
  'retryAt',
  'lossReason',
  'lossDetail',
  'lossResumeAt',
  'convertedPersonId',
] as const

export const CrmLeadStageEventRepository = {
  async listByLead(
    leadId: string,
    workspaceId: string,
  ): Promise<Result<CrmLeadStageEvent[]>> {
    try {
      const events = await prisma.crmLeadStageEvent.findMany({
        where: { leadId, workspaceId },
        orderBy: { createdAt: 'desc' },
      })
      return ok(events)
    } catch (error) {
      return err(dbError('Failed to list CRM lead stage events', error))
    }
  },

  async findById(
    id: string,
    workspaceId: string,
    leadId?: string,
  ): Promise<Result<CrmLeadStageEvent>> {
    try {
      const event = await prisma.crmLeadStageEvent.findFirst({
        where: { id, workspaceId, ...(leadId ? { leadId } : {}) },
      })
      if (!event) return err(crmLeadStageEventNotFound())
      return ok(event)
    } catch (error) {
      return err(dbError('Failed to find CRM lead stage event', error))
    }
  },

  /** Reverted rows count too: an undone automatic move is not redone. */
  async findAutomaticByKey(
    leadId: string,
    event: string,
    refId: string | null,
  ): Promise<Result<CrmLeadStageEvent | null>> {
    try {
      const found = await prisma.crmLeadStageEvent.findFirst({
        where: { leadId, mode: 'AUTOMATIC', event, refId },
      })
      return ok(found)
    } catch (error) {
      return err(dbError('Failed to find CRM lead stage event by key', error))
    }
  },

  async countAutomaticSince(
    leadId: string,
    since: Date,
  ): Promise<Result<number>> {
    try {
      const count = await prisma.crmLeadStageEvent.count({
        where: { leadId, mode: 'AUTOMATIC', createdAt: { gte: since } },
      })
      return ok(count)
    } catch (error) {
      return err(dbError('Failed to count CRM lead stage events', error))
    }
  },

  /**
   * Stamps the event as reverted and puts the lead back as it was, in one
   * transaction. Refuses an event that is already reverted.
   */
  async revert(
    id: string,
    data: {
      leadId: string
      workspaceId: string
      revertedById: string
      restore: Prisma.CrmLeadUncheckedUpdateInput
      /** Opportunity created by the move, archived with it. */
      deleteOpportunityId?: string
      /** Person created by the move, archived with it. */
      archivePersonId?: string
      /** The history row of the undo itself (a stage change like any other). */
      undo: { fromStage: CrmLeadStage; toStage: CrmLeadStage }
    },
  ): Promise<Result<CrmLeadStageEvent>> {
    try {
      const reverted = await prisma.$transaction(async (tx) => {
        const stamped = await tx.crmLeadStageEvent.updateMany({
          where: { id, leadId: data.leadId, revertedAt: null },
          data: { revertedAt: new Date(), revertedById: data.revertedById },
        })
        if (stamped.count === 0) return null

        if (data.deleteOpportunityId) {
          await tx.crmOpportunity.updateMany({
            where: {
              id: data.deleteOpportunityId,
              workspaceId: data.workspaceId,
              deletedAt: null,
            },
            data: { deletedAt: new Date() },
          })
        }

        if (data.archivePersonId) {
          await tx.crmPerson.updateMany({
            where: {
              id: data.archivePersonId,
              workspaceId: data.workspaceId,
              deletedAt: null,
            },
            data: { deletedAt: new Date() },
          })
        }

        await tx.crmLead.update({
          where: { id: data.leadId },
          data: { ...data.restore, updatedById: data.revertedById },
        })
        await tx.crmLeadStageEvent.create({
          data: {
            leadId: data.leadId,
            workspaceId: data.workspaceId,
            fromStage: data.undo.fromStage,
            toStage: data.undo.toStage,
            mode: 'MANUAL',
            source: 'revert',
            refId: id,
            actorId: data.revertedById,
          },
        })
        return tx.crmLeadStageEvent.findUniqueOrThrow({ where: { id } })
      })
      if (!reverted) return err(crmLeadStageEventNotFound())
      return ok(reverted)
    } catch (error) {
      return err(dbError('Failed to revert CRM lead stage event', error))
    }
  },
}
