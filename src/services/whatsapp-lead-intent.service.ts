import type { WhatsAppMessage } from '@prisma/client'
import { logger } from '@/lib/axiom/logger'
import {
  detectCommercialSignals,
  type LeadSignalKind,
} from '@/src/lib/crm-lead-signals'
import { WhatsAppContactRepository } from '@/src/repositories/whatsapp-contact.repository'
import { WhatsAppConversationRepository } from '@/src/repositories/whatsapp-conversation.repository'
import { CrmLeadSignalService } from './crm-lead-signal.service'

type InboundMessage = Pick<
  WhatsAppMessage,
  'id' | 'workspaceId' | 'conversationId' | 'text' | 'createdAt'
>

/**
 * Feeds what a customer says on WhatsApp into the lead classification: every
 * reply counts as interaction (once a day per conversation) and the
 * commercial signals read from the text are recorded per message. `aiSignals`
 * is the AI's reading of the conversation; without it the keyword fallback
 * reads the message. Failures are logged only: the inbound flow never waits.
 */
export const WhatsAppLeadIntentService = {
  async apply(
    message: InboundMessage,
    aiSignals: LeadSignalKind[] | null,
  ): Promise<void> {
    try {
      const conversation = await WhatsAppConversationRepository.findByIdRaw(
        message.conversationId,
      )
      if (!conversation.ok || !conversation.value) return
      const contact = await WhatsAppContactRepository.findById(
        conversation.value.contactId,
        message.workspaceId,
      )
      if (!contact.ok || !contact.value) return

      const target = {
        workspaceId: message.workspaceId,
        contact: {
          personId: contact.value.crmPersonId,
          phone: contact.value.waId,
        },
        excerpt: message.text,
      }
      const day = message.createdAt.toISOString().slice(0, 10)
      await CrmLeadSignalService.record({
        ...target,
        kind: 'lead_replied',
        eventKey: `whatsapp:replied:${message.conversationId}:${day}`,
        source: 'whatsapp',
        excerpt: null,
      })

      const signals = aiSignals ?? detectCommercialSignals(message.text ?? '')
      for (const kind of signals) {
        await CrmLeadSignalService.record({
          ...target,
          kind,
          eventKey: `whatsapp:${message.id}`,
          source: aiSignals ? 'ai' : 'whatsapp',
        })
      }
    } catch (error) {
      logger.error('whatsapp.lead_intent_failed', {
        component: 'WhatsAppLeadIntentService',
        messageId: message.id,
        message: error instanceof Error ? error.message : String(error),
      })
    }
  },
}
