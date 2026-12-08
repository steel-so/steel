import { createHash } from 'node:crypto'
import type {
  CrmCampaignRecipient,
  WhatsAppMessage,
  WhatsAppMessageStatus,
} from '@prisma/client'
import { logger } from '@/lib/axiom/logger'
import { emitWorkflowTrigger } from '@/src/lib/crm-workflow/emit'
import type {
  CrmTriggerChannel,
  CrmTriggerSource,
  CrmWorkflowSystemTriggerType,
} from '@/src/lib/crm-workflow/triggers'
import { CrmCampaignRecipientRepository } from '@/src/repositories/crm-campaign.repository'
import { WhatsAppConversationRepository } from '@/src/repositories/whatsapp-conversation.repository'

/**
 * Glue between the host flows (webhooks, tracking, bridges) and
 * `emitWorkflowTrigger`: each function turns what the host holds into the
 * trigger input, so the host keeps a single `void emitX(...)` line. Like the
 * emit itself, none of them throws.
 */

const shortHash = (value: string) =>
  createHash('sha1').update(value).digest('hex').slice(0, 16)

type CampaignRecipientRef = Pick<
  CrmCampaignRecipient,
  'id' | 'workspaceId' | 'campaignId' | 'personId' | 'leadId' | 'email' | 'waId'
>

/**
 * A campaign recipient reached a stage (delivered, opened, clicked, replied...).
 * `once` identifies the event inside the recipient: the stage name, or the
 * stage plus the URL for clicks. `recipient` may be the row or just its id.
 */
export async function emitCampaignRecipientTrigger(input: {
  kind: CrmWorkflowSystemTriggerType
  recipient: CampaignRecipientRef | string
  channel: CrmTriggerChannel
  once: string
  at: Date
  data?: Record<string, unknown>
}): Promise<void> {
  try {
    let recipient: CampaignRecipientRef | null = null
    if (typeof input.recipient === 'string') {
      const found = await CrmCampaignRecipientRepository.findById(
        input.recipient,
      )
      recipient = found.ok ? found.value : null
    } else {
      recipient = input.recipient
    }
    if (!recipient) return
    await emitWorkflowTrigger(input.kind, {
      workspaceId: recipient.workspaceId,
      refId: `campaign:${recipient.id}:${input.once}`,
      entityId: recipient.id,
      leadId: recipient.leadId,
      personId: recipient.personId,
      email: recipient.email,
      phone: recipient.waId,
      channel: input.channel,
      source: 'campaign',
      occurredAt: input.at,
      data: { campaignId: recipient.campaignId, ...input.data },
    })
  } catch (error) {
    logHookFailure('campaign', error)
  }
}

/** Idempotency part of a click: once per recipient and URL. */
export const clickOnce = (url: string) => `clicked:${shortHash(url)}`

/** Delivery receipt of a chat message the workspace sent on WhatsApp. */
export async function emitWhatsAppStatusTrigger(
  message: Pick<
    WhatsAppMessage,
    'id' | 'workspaceId' | 'conversationId' | 'direction' | 'text'
  >,
  status: WhatsAppMessageStatus,
): Promise<void> {
  const kind =
    status === 'DELIVERED'
      ? 'message-delivered'
      : status === 'READ'
        ? 'message-read'
        : null
  if (!kind || message.direction !== 'OUT') return
  await emitWorkflowTrigger(kind, {
    workspaceId: message.workspaceId,
    refId: `whatsapp:${message.id}:${status}`,
    entityId: message.id,
    channel: 'WHATSAPP',
    source: 'chat',
    data: { messageId: message.id, conversationId: message.conversationId },
    lookup: () =>
      conversationContact(message.workspaceId, message.conversationId),
  })
}

async function conversationContact(
  workspaceId: string,
  conversationId: string,
) {
  const conversation = await WhatsAppConversationRepository.findById(
    conversationId,
    workspaceId,
  )
  const contact = conversation.ok ? conversation.value?.contact : null
  return contact ? { personId: contact.crmPersonId, phone: contact.waId } : null
}

/**
 * An inbound WhatsApp message: always a reply, and a button click when the
 * contact tapped one of our buttons.
 */
export async function emitWhatsAppInboundTriggers(input: {
  workspaceId: string
  conversationId: string
  messageId: string
  text: string | null
  type: string
  buttonPayload?: string | null
  contact: { waId: string; crmPersonId: string | null }
  at: Date
}): Promise<void> {
  const base = {
    workspaceId: input.workspaceId,
    refId: `whatsapp:${input.messageId}`,
    entityId: input.messageId,
    personId: input.contact.crmPersonId,
    phone: input.contact.waId,
    channel: 'WHATSAPP' as const,
    source: 'chat' as CrmTriggerSource,
    occurredAt: input.at,
  }
  await emitWorkflowTrigger('message-replied', {
    ...base,
    data: {
      messageId: input.messageId,
      conversationId: input.conversationId,
      text: input.text,
    },
  })
  if (input.type === 'BUTTON' && input.buttonPayload) {
    await emitWorkflowTrigger('button-clicked', {
      ...base,
      data: {
        messageId: input.messageId,
        conversationId: input.conversationId,
        buttonText: input.text,
        buttonPayload: input.buttonPayload,
      },
    })
  }
}

function logHookFailure(hook: string, error: unknown) {
  logger.warn('crm.workflow.emit_hook_failed', {
    component: 'emit-hooks',
    hook,
    message: error instanceof Error ? error.message : String(error),
  })
}
