import type { WhatsAppConnection, WhatsAppContact } from '@prisma/client'
import { logger } from '@/lib/axiom/logger'
import { leadPhoneFromWaId } from '@/src/lib/whatsapp/ad-referral'
import { CrmLeadService } from '@/src/services/crm-lead.service'

/**
 * Turns a contact that opened a conversation on a line with `captureLeads`
 * on into a CRM lead (origin WhatsApp). Dedupe by phone is the lead intake's
 * job, so a returning contact matches its existing lead. Failures are logged
 * only: lead capture never breaks the inbound flow.
 */
export const WhatsAppLeadCaptureService = {
  async capture(
    connection: Pick<
      WhatsAppConnection,
      'id' | 'workspaceId' | 'createdById' | 'captureLeads'
    >,
    contact: Pick<WhatsAppContact, 'id' | 'name' | 'waId'>,
  ): Promise<void> {
    if (!connection.captureLeads) return
    const phone = leadPhoneFromWaId(contact.waId)
    if (!phone) return

    const intake = await CrmLeadService.intake(
      connection.workspaceId,
      {
        kind: 'system',
        createdById: connection.createdById,
        via: 'whatsapp_capture',
        refId: connection.id,
      },
      {
        name: contact.name?.trim() || phone,
        phones: [phone],
        source: 'WhatsApp',
        channel: 'WhatsApp',
      },
    )
    if (!intake.ok) {
      logger.warn('whatsapp.lead_capture_failed', {
        component: 'WhatsAppLeadCaptureService',
        workspaceId: connection.workspaceId,
        connectionId: connection.id,
        reason: intake.error.code,
      })
    }
  },
}
