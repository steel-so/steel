import { logger } from '@/lib/axiom/logger'
import { isAutomatedEmailReply } from '@/src/lib/crm-email-reply'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmLeadFunnelRepository } from '@/src/repositories/crm-lead-funnel.repository'
import { notifyCrmLeadReplied } from './crm-notification-helpers'

interface InboundEmail {
  workspaceId: string
  /** Id of the logged message: the catalog sends one notice per message. */
  messageId: string
  fromEmail: string
  subject?: string | null
  snippet?: string | null
  personId?: string | null
  opportunityId?: string | null
}

/**
 * The e-mail twin of the WhatsApp path: when an inbound e-mail comes from an
 * open lead, tells its owner through the catalog (`LEAD_REPLIED`, so the
 * user's preferences, the manager's limits and the daily cap apply). Bounces,
 * auto-replies and out-of-office notes are ignored. Idempotent per message
 * id; never throws.
 */
export const CrmEmailReplyNotifier = {
  async notify(input: InboundEmail): Promise<number> {
    try {
      if (isAutomatedEmailReply(input)) return 0
      const leadId = await CrmLeadFunnelRepository.findLeadId({
        workspaceId: input.workspaceId,
        personId: input.personId,
        opportunityId: input.opportunityId,
        email: input.fromEmail,
      })
      if (!leadId.ok || !leadId.value) return 0
      const lead = await CrmLeadRepository.findById(
        leadId.value,
        input.workspaceId,
      )
      if (!lead.ok) return 0
      return await notifyCrmLeadReplied({
        workspaceId: input.workspaceId,
        leadId: lead.value.id,
        leadName: lead.value.name,
        ownerId: lead.value.ownerId,
        channel: 'EMAIL',
        messageId: input.messageId,
        snippet: input.snippet ?? input.subject ?? null,
      })
    } catch (error) {
      logger.warn('crm.email_reply_notify_failed', {
        component: 'CrmEmailReplyNotifier',
        messageId: input.messageId,
        message: error instanceof Error ? error.message : String(error),
      })
      return 0
    }
  },
}
