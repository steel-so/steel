import type { WhatsAppMessage } from '@prisma/client'
import { logger } from '@/lib/axiom/logger'
import { whatsappErrorText } from '@/src/lib/crm-campaign/whatsapp-error-code'
import { WhatsAppAiCampaignRepository } from '@/src/repositories/whatsapp-ai-campaign.repository'
import { WhatsAppConversationRepository } from '@/src/repositories/whatsapp-conversation.repository'
import { closeWhatsAppConversationBySystem } from './whatsapp-conversation.service'

const COMPONENT = 'WhatsAppAiCampaignFailureService'
const UNKNOWN_FAILURE = 'O WhatsApp não entregou a mensagem'

export const WhatsAppAiCampaignFailureService = {
  /**
   * Closes a conversation the campaign opened for a message that failed. One
   * a person took, or where the contact wrote after `since`, stays open.
   * Never fails the caller: the send is already settled.
   */
  async closeUnattended(input: {
    workspaceId: string
    conversationId: string
    since: Date | null
    reason: string
  }): Promise<void> {
    const found = await WhatsAppConversationRepository.findById(
      input.conversationId,
      input.workspaceId,
    )
    const conversation = found.ok ? found.value : null
    if (!conversation || conversation.status === 'CLOSED') return
    if (conversation.assignedUserId) return
    if (
      conversation.lastInboundAt &&
      (!input.since || conversation.lastInboundAt >= input.since)
    ) {
      return
    }
    const closed = await closeWhatsAppConversationBySystem(conversation, {
      source: 'AI_CAMPAIGN',
      reason: `Mensagem da campanha não entregue: ${input.reason}`,
      attended: false,
    })
    if (!closed.ok) {
      logger.warn('whatsapp.ai_campaign.close_failed_conversation_failed', {
        component: COMPONENT,
        conversationId: conversation.id,
        reason: closed.error.code,
      })
    }
  },

  /** A chat message the provider reported as FAILED after accepting it. */
  async onMessageFailed(
    message: WhatsAppMessage,
    error: string | null | undefined,
  ): Promise<void> {
    if (message.type !== 'TEMPLATE' || !message.providerMessageId) return
    const reason = error ? whatsappErrorText(error) : UNKNOWN_FAILURE
    const failed = await WhatsAppAiCampaignRepository.failSentRecipient({
      conversationId: message.conversationId,
      providerMessageId: message.providerMessageId,
      errorMessage: reason,
    })
    if (!failed.ok) {
      logger.error('whatsapp.ai_campaign.mark_failed_failed', {
        component: COMPONENT,
        messageId: message.id,
        reason: failed.error.code,
      })
      return
    }
    if (!failed.value?.openedConversation) return
    await WhatsAppAiCampaignFailureService.closeUnattended({
      workspaceId: message.workspaceId,
      conversationId: message.conversationId,
      since: failed.value.sentAt,
      reason,
    })
  },
}
