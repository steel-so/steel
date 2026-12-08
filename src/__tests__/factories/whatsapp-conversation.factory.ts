import { createId } from '@paralleldrive/cuid2'
import type { WhatsAppConversation } from '@prisma/client'
import type { WhatsAppConversationWithPreview } from '@/src/repositories/whatsapp-conversation.repository'
import { createFakeWhatsAppContact } from './whatsapp-contact.factory'
import type { createFakeWhatsAppMessage } from './whatsapp-message.factory'

export function createFakeWhatsAppConversation(
  overrides?: Partial<WhatsAppConversation>,
): WhatsAppConversation {
  const now = new Date()
  return {
    id: createId(),
    workspaceId: createId(),
    connectionId: createId(),
    contactId: createId(),
    status: 'NEW',
    assignedUserId: 'u1',
    teamId: null,
    aiActive: false,
    aiHandoff: false,
    unreadCount: 0,
    avgSentimentScore: null,
    lastMessageAt: now,
    lastInboundAt: null,
    pinnedAt: null,
    archivedAt: null,
    deletedAt: null,
    clearedAt: null,
    closedAt: null,
    closeReason: null,
    closeOutcome: null,
    closeStatusIds: [],
    closeStatusLabels: [],
    sentimentAlertedAt: null,
    aiCampaignId: null,
    leadId: null,
    crmCampaignId: null,
    aiInsights: null,
    aiInsightsAt: null,
    queuedAt: null,
    unassignedReminderAt: null,
    firstInboundAt: null,
    firstResponseAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

export function createFakeWhatsAppConversationWithPreview(
  overrides?: Partial<WhatsAppConversation> & {
    contact?: ReturnType<typeof createFakeWhatsAppContact>
    messages?: ReturnType<typeof createFakeWhatsAppMessage>[]
    team?: { id: string; name: string } | null
    lead?: { id: string; name: string } | null
    crmCampaign?: { id: string; name: string } | null
  },
): WhatsAppConversationWithPreview {
  const {
    contact,
    messages,
    team,
    lead,
    crmCampaign,
    ...conversationOverrides
  } = overrides ?? {}
  const conversation = createFakeWhatsAppConversation(conversationOverrides)

  return {
    ...conversation,
    contact:
      contact ?? createFakeWhatsAppContact({ id: conversation.contactId }),
    messages: messages ?? [],
    lead: lead ?? null,
    crmCampaign: crmCampaign ?? null,
    team:
      team !== undefined
        ? team
        : conversation.teamId
          ? { id: conversation.teamId, name: 'Equipe' }
          : null,
  }
}
