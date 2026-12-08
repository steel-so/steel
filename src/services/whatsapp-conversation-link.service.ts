import { logger } from '@/lib/axiom/logger'
import { ok, type Result } from '@/src/lib/result'
import { leadPhoneFromWaId } from '@/src/lib/whatsapp/ad-referral'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { WhatsAppConversationRepository } from '@/src/repositories/whatsapp-conversation.repository'
import { WhatsAppConversationInsightsRepository } from '@/src/repositories/whatsapp-conversation-insights.repository'

export interface ConversationLinkOutcome {
  leadId: string | null
  crmCampaignId: string | null
}

/**
 * Ties a conversation to the CRM lead (matched by the contact's phone or by
 * the e-mails of its CRM person) and to the CRM campaign that last messaged
 * that number. Idempotent: it only fills what is still empty, so a manual or
 * earlier link is never overwritten.
 */
export const WhatsAppConversationLinkService = {
  async link(conversationId: string): Promise<Result<ConversationLinkOutcome>> {
    const found =
      await WhatsAppConversationRepository.findByIdRaw(conversationId)
    if (!found.ok) return found
    const conversation = found.value
    if (!conversation) return ok({ leadId: null, crmCampaignId: null })

    let leadId = conversation.leadId
    let crmCampaignId = conversation.crmCampaignId
    if (leadId && crmCampaignId) return ok({ leadId, crmCampaignId })

    const identity =
      await WhatsAppConversationInsightsRepository.findContactIdentity(
        conversation.workspaceId,
        conversation.contactId,
      )
    if (!identity.ok) return identity
    if (!identity.value) return ok({ leadId, crmCampaignId })

    if (!leadId) {
      const phone = leadPhoneFromWaId(identity.value.waId)
      const lead = await CrmLeadRepository.findOpenByContacts(
        conversation.workspaceId,
        {
          emails: identity.value.personEmails.map((e) =>
            e.trim().toLowerCase(),
          ),
          phones: phone ? [phone] : [],
        },
      )
      if (!lead.ok) return lead
      leadId = lead.value?.id ?? null
    }

    if (!crmCampaignId) {
      const campaign =
        await WhatsAppConversationInsightsRepository.findLatestCampaignId(
          conversation.workspaceId,
          identity.value.waId,
          conversation.createdAt,
        )
      if (!campaign.ok) return campaign
      crmCampaignId = campaign.value
    }

    if (
      leadId !== conversation.leadId ||
      crmCampaignId !== conversation.crmCampaignId
    ) {
      const updated = await WhatsAppConversationRepository.update(
        conversationId,
        { leadId, crmCampaignId },
      )
      if (!updated.ok) return updated
      logger.info('whatsapp.conversation_linked', {
        component: 'WhatsAppConversationLinkService',
        workspaceId: conversation.workspaceId,
        conversationId,
        leadId,
        crmCampaignId,
      })
    }
    return ok({ leadId, crmCampaignId })
  },
}
