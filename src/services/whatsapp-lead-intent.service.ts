import type { WhatsAppMessage } from '@prisma/client'
import { logger } from '@/lib/axiom/logger'
import {
  detectCommercialSignals,
  type LeadSignalKind,
} from '@/src/lib/crm-lead-signals'
import { emitWorkflowTrigger } from '@/src/lib/crm-workflow/emit'
import { localDayKey } from '@/src/lib/local-day'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmLeadFunnelRepository } from '@/src/repositories/crm-lead-funnel.repository'
import { CrmLeadSignalRepository } from '@/src/repositories/crm-lead-signal.repository'
import { WhatsAppContactRepository } from '@/src/repositories/whatsapp-contact.repository'
import { WhatsAppConversationRepository } from '@/src/repositories/whatsapp-conversation.repository'
import { WhatsAppSchedulingSettingsRepository } from '@/src/repositories/whatsapp-scheduling.repository'
import { assertModuleEnabled } from './authz'
import { COMMERCIAL_REFUSAL_SOURCE } from './crm-lead-automation.service'
import { CrmLeadFunnelTrigger } from './crm-lead-funnel-trigger'
import { CrmLeadSignalService } from './crm-lead-signal.service'
import {
  notifyCrmCommercialInterest,
  notifyCrmLeadReplied,
} from './crm-notification-helpers'

type InboundMessage = Pick<
  WhatsAppMessage,
  'id' | 'workspaceId' | 'conversationId' | 'text' | 'createdAt'
>

/** Only a price or demo request makes a refusal-lost lead worth a warning. */
const LOST_LEAD_WARNING_KINDS: LeadSignalKind[] = [
  'price_requested',
  'demo_requested',
]

/** Tells the lead owner (catalog notice) about the message that showed interest. */
async function notifyLeadOwner(
  kind: 'interest' | 'replied',
  ref: { workspaceId: string; personId: string | null; phone: string },
  message: InboundMessage,
): Promise<void> {
  try {
    const leadId = await CrmLeadFunnelRepository.findLeadId(ref)
    if (!leadId.ok || !leadId.value) return
    const lead = await CrmLeadRepository.findById(leadId.value, ref.workspaceId)
    if (!lead.ok) return
    const notify =
      kind === 'interest' ? notifyCrmCommercialInterest : notifyCrmLeadReplied
    await notify({
      workspaceId: ref.workspaceId,
      leadId: lead.value.id,
      leadName: lead.value.name,
      ownerId: lead.value.ownerId,
      snippet: message.text ?? '',
      channel: 'WHATSAPP',
      messageId: message.id,
    })
  } catch (error) {
    logger.warn('whatsapp.lead_intent_notify_failed', {
      component: 'WhatsAppLeadIntentService',
      messageId: message.id,
      message: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * A lead the automatic refusal closed asked for price or a demo again: tell
 * the owner, once per lead and local day, and leave the lead Lost (no points,
 * no stage or temperature change). The notice carries no message excerpt.
 */
async function warnLostLeadInterest(
  ref: { workspaceId: string; personId: string | null; phone: string },
  message: InboundMessage,
  day: string,
): Promise<void> {
  try {
    const crm = await assertModuleEnabled(ref.workspaceId, 'CRM')
    if (!crm.ok) return
    const lost = await CrmLeadSignalRepository.findRefusalLostLeads(
      ref.workspaceId,
      { personId: ref.personId, phone: ref.phone },
      COMMERCIAL_REFUSAL_SOURCE,
    )
    if (!lost.ok) return
    for (const lead of lost.value) {
      await notifyCrmCommercialInterest({
        workspaceId: ref.workspaceId,
        leadId: lead.id,
        leadName: lead.name,
        ownerId: lead.ownerId,
        snippet: '',
        channel: 'WHATSAPP',
        messageId: message.id,
        lostLeadDay: day,
      })
    }
  } catch (error) {
    logger.warn('whatsapp.lost_lead_interest_failed', {
      component: 'WhatsAppLeadIntentService',
      messageId: message.id,
      message: error instanceof Error ? error.message : String(error),
    })
  }
}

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
      // "Once a day" follows the workspace's calendar, not UTC: a reply at
      // 21:10 in Brasília is still the same day.
      const scheduling =
        await WhatsAppSchedulingSettingsRepository.findByWorkspace(
          message.workspaceId,
        )
      const day = localDayKey(
        message.createdAt,
        scheduling.ok ? scheduling.value?.timezone : null,
      )
      await CrmLeadSignalService.record({
        ...target,
        kind: 'lead_replied',
        eventKey: `whatsapp:replied:${message.conversationId}:${day}`,
        source: 'whatsapp',
        excerpt: null,
      })

      void notifyLeadOwner(
        'replied',
        {
          workspaceId: message.workspaceId,
          personId: contact.value.crmPersonId,
          phone: contact.value.waId,
        },
        message,
      )

      const detected = aiSignals ?? detectCommercialSignals(message.text ?? '')
      // The AI reads the conversation, so it can repeat an old refusal on a new
      // "Oi". A refusal closes the lead, so the current message itself must
      // carry it (keywords) and must not be a postponement or a mixed ask.
      const signals =
        detected.includes('commercial_refusal') &&
        !detectCommercialSignals(message.text ?? '').includes(
          'commercial_refusal',
        )
          ? detected.filter((kind) => kind !== 'commercial_refusal')
          : detected
      for (const kind of signals) {
        await CrmLeadSignalService.record({
          ...target,
          kind,
          eventKey: `whatsapp:${message.id}`,
          source: aiSignals ? 'ai' : 'whatsapp',
        })
      }

      if (signals.includes('commercial_refusal')) {
        // A clear refusal closes the lead as lost (reversible by the owner).
        void CrmLeadFunnelTrigger.fire(
          {
            workspaceId: message.workspaceId,
            personId: contact.value.crmPersonId,
            phone: contact.value.waId,
          },
          'SALE_LOST',
          COMMERCIAL_REFUSAL_SOURCE,
          message.id,
          { lossReason: 'NO_INTEREST' },
        )
      }

      if (signals.some((kind) => LOST_LEAD_WARNING_KINDS.includes(kind))) {
        void warnLostLeadInterest(
          {
            workspaceId: message.workspaceId,
            personId: contact.value.crmPersonId,
            phone: contact.value.waId,
          },
          message,
          day,
        )
      }

      if (signals.some((kind) => kind !== 'commercial_refusal')) {
        const ref = {
          workspaceId: message.workspaceId,
          personId: contact.value.crmPersonId,
          phone: contact.value.waId,
        }
        void CrmLeadFunnelTrigger.fire(
          ref,
          'COMMERCIAL_INTEREST',
          'whatsapp_intent',
          message.id,
        )
        void notifyLeadOwner('interest', ref, message)
        void emitWorkflowTrigger('commercial-interest-detected', {
          workspaceId: message.workspaceId,
          refId: `whatsapp:${message.id}`,
          entityId: message.id,
          personId: ref.personId,
          phone: ref.phone,
          channel: 'WHATSAPP',
          source: 'chat',
          occurredAt: message.createdAt,
          data: {
            signals: signals.filter((kind) => kind !== 'commercial_refusal'),
            excerpt: message.text?.slice(0, 200) ?? null,
            conversationId: message.conversationId,
            viaAi: aiSignals !== null,
          },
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
