import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

export type UnansweredWhatsAppMessage = {
  id: string
  workspaceId: string
  conversationId: string
  sentAt: Date
  waId: string
  personId: string | null
}

export type UnansweredEmailMessage = {
  id: string
  workspaceId: string
  personId: string
  sentAt: Date
  subject: string | null
}

export type ExpiringContract = {
  id: string
  workspaceId: string
  customerId: string
  name: string
  endDate: Date
  autoRenew: boolean
  value: number
  personId: string | null
  companyId: string | null
  sourceLeadId: string | null
}

type Window = {
  workspaceId: string
  /** Sent strictly after this instant. */
  sentAfter: Date
  /** Sent at or before this instant (now minus the configured wait). */
  sentBefore: Date
  limit: number
}

export const CrmWorkflowTriggerRepository = {
  /**
   * Claims an event for a workflow: `true` when this call is the first one,
   * `false` when the workflow already started from it. The unique
   * (workflow, key) row is the idempotency guard of every emit and scan.
   */
  async claim(input: {
    workflowId: string
    workspaceId: string
    dedupeKey: string
  }): Promise<Result<boolean>> {
    try {
      const created = await prisma.crmWorkflowTriggerDelivery.createMany({
        data: [input],
        skipDuplicates: true,
      })
      return ok(created.count === 1)
    } catch (error) {
      return err(dbError('Failed to claim the workflow trigger event', error))
    }
  },

  /** Which of these events the workflow already started from. */
  async listClaimed(
    workflowId: string,
    dedupeKeys: string[],
  ): Promise<Result<Set<string>>> {
    if (dedupeKeys.length === 0) return ok(new Set())
    try {
      const rows = await prisma.crmWorkflowTriggerDelivery.findMany({
        where: { workflowId, dedupeKey: { in: dedupeKeys } },
        select: { dedupeKey: true },
      })
      return ok(new Set(rows.map((row) => row.dedupeKey)))
    } catch (error) {
      return err(dbError('Failed to read the workflow trigger events', error))
    }
  },

  /** Gives a claim back when the run could not be created, so a retry works. */
  async release(workflowId: string, dedupeKey: string): Promise<void> {
    try {
      await prisma.crmWorkflowTriggerDelivery.deleteMany({
        where: { workflowId, dedupeKey },
      })
    } catch {
      // The claim stays: the event is skipped rather than fired twice.
    }
  },

  async pruneDeliveries(before: Date): Promise<Result<number>> {
    try {
      const deleted = await prisma.crmWorkflowTriggerDelivery.deleteMany({
        where: { createdAt: { lt: before } },
      })
      return ok(deleted.count)
    } catch (error) {
      return err(dbError('Failed to prune the workflow trigger events', error))
    }
  },

  /**
   * The last message the workspace sent in each WhatsApp conversation, inside
   * the window, that the contact never answered (no inbound message after it
   * and no newer outbound one: a follow-up restarts the wait).
   */
  async listUnansweredWhatsApp(
    window: Window,
  ): Promise<Result<UnansweredWhatsAppMessage[]>> {
    try {
      const rows = await prisma.$queryRaw<
        {
          id: string
          workspace_id: string
          conversation_id: string
          created_at: Date
          wa_id: string
          crm_person_id: string | null
        }[]
      >`
        SELECT m.id, m.workspace_id, m.conversation_id, m.created_at,
               ct.wa_id, ct.crm_person_id
        FROM whatsapp_messages m
        JOIN whatsapp_conversations c ON c.id = m.conversation_id
        JOIN whatsapp_contacts ct ON ct.id = c.contact_id
        WHERE m.workspace_id = ${window.workspaceId}
          AND m.direction = 'OUT'
          AND m.status IN ('SENT', 'DELIVERED', 'READ')
          AND m.deleted_at IS NULL
          AND m.created_at > ${window.sentAfter}
          AND m.created_at <= ${window.sentBefore}
          AND NOT EXISTS (
            SELECT 1 FROM whatsapp_messages later
            WHERE later.conversation_id = m.conversation_id
              AND later.deleted_at IS NULL
              AND later.created_at > m.created_at
              AND (later.direction = 'IN' OR later.status <> 'FAILED')
          )
        ORDER BY m.created_at ASC
        LIMIT ${window.limit}`
      return ok(
        rows.map((row) => ({
          id: row.id,
          workspaceId: row.workspace_id,
          conversationId: row.conversation_id,
          sentAt: row.created_at,
          waId: row.wa_id,
          personId: row.crm_person_id,
        })),
      )
    } catch (error) {
      return err(dbError('Failed to list unanswered WhatsApp messages', error))
    }
  },

  /** Same for the CRM e-mail log: last outbound e-mail to a person, unanswered. */
  async listUnansweredEmail(
    window: Window,
  ): Promise<Result<UnansweredEmailMessage[]>> {
    try {
      const rows = await prisma.$queryRaw<
        {
          id: string
          workspace_id: string
          person_id: string
          sent_at: Date
          subject: string | null
        }[]
      >`
        SELECT e.id, e.workspace_id, e.person_id, e.sent_at, e.subject
        FROM crm_email_messages e
        WHERE e.workspace_id = ${window.workspaceId}
          AND e.direction = 'OUTBOUND'
          AND e.person_id IS NOT NULL
          AND e.sent_at > ${window.sentAfter}
          AND e.sent_at <= ${window.sentBefore}
          AND NOT EXISTS (
            SELECT 1 FROM crm_email_messages later
            WHERE later.workspace_id = e.workspace_id
              AND later.person_id = e.person_id
              AND later.sent_at > e.sent_at
          )
        ORDER BY e.sent_at ASC
        LIMIT ${window.limit}`
      return ok(
        rows.map((row) => ({
          id: row.id,
          workspaceId: row.workspace_id,
          personId: row.person_id,
          sentAt: row.sent_at,
          subject: row.subject,
        })),
      )
    } catch (error) {
      return err(dbError('Failed to list unanswered e-mails', error))
    }
  },

  /** Active contracts of the workspace that end between `from` and `to`. */
  async listExpiringContracts(
    workspaceId: string,
    from: Date,
    to: Date,
    limit: number,
  ): Promise<Result<ExpiringContract[]>> {
    try {
      const rows = await prisma.crmCustomerContract.findMany({
        where: {
          workspaceId,
          status: 'ACTIVE',
          endDate: { gte: from, lte: to },
        },
        orderBy: { endDate: 'asc' },
        take: limit,
        select: {
          id: true,
          workspaceId: true,
          customerId: true,
          name: true,
          endDate: true,
          autoRenew: true,
          value: true,
          customer: {
            select: { personId: true, companyId: true, sourceLeadId: true },
          },
        },
      })
      return ok(
        rows.flatMap((row) =>
          row.endDate
            ? [
                {
                  id: row.id,
                  workspaceId: row.workspaceId,
                  customerId: row.customerId,
                  name: row.name,
                  endDate: row.endDate,
                  autoRenew: row.autoRenew,
                  value: Number(row.value),
                  personId: row.customer.personId,
                  companyId: row.customer.companyId,
                  sourceLeadId: row.customer.sourceLeadId,
                },
              ]
            : [],
        ),
      )
    } catch (error) {
      return err(dbError('Failed to list the expiring contracts', error))
    }
  },
}
