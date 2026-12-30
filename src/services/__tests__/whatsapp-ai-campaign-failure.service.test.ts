import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeWhatsAppConversationWithPreview } from '@/src/__tests__/factories/whatsapp-conversation.factory'
import { createFakeWhatsAppMessage } from '@/src/__tests__/factories/whatsapp-message.factory'
import { ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/repositories/whatsapp-ai-campaign.repository', () => ({
  WhatsAppAiCampaignRepository: { failSentRecipient: vi.fn() },
}))
vi.mock('@/src/repositories/whatsapp-conversation.repository')
vi.mock('../whatsapp-conversation.service', () => ({
  closeWhatsAppConversationBySystem: vi.fn(),
}))

import { WhatsAppAiCampaignRepository } from '@/src/repositories/whatsapp-ai-campaign.repository'
import { WhatsAppConversationRepository } from '@/src/repositories/whatsapp-conversation.repository'
import { WhatsAppAiCampaignFailureService } from '../whatsapp-ai-campaign-failure.service'
import { closeWhatsAppConversationBySystem } from '../whatsapp-conversation.service'

const failSent = vi.mocked(WhatsAppAiCampaignRepository.failSentRecipient)
const findConversation = vi.mocked(WhatsAppConversationRepository.findById)
const close = vi.mocked(closeWhatsAppConversationBySystem)

const sentAt = new Date('2026-12-30T14:00:00Z')
const before = new Date('2026-12-29T10:00:00Z')
const after = new Date('2026-12-30T14:05:00Z')

const message = createFakeWhatsAppMessage({
  id: 'm1',
  workspaceId: 'ws1',
  conversationId: 'conv1',
  type: 'TEMPLATE',
  providerMessageId: 'wamid.1',
})

function arrange(
  conversation: Parameters<typeof createFakeWhatsAppConversationWithPreview>[0],
  openedConversation = true,
) {
  failSent.mockResolvedValue(ok({ openedConversation, sentAt } as never))
  findConversation.mockResolvedValue(
    ok(
      createFakeWhatsAppConversationWithPreview({
        id: 'conv1',
        status: 'NEW',
        assignedUserId: null,
        lastInboundAt: null,
        ...conversation,
      }),
    ),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  close.mockResolvedValue(ok(undefined))
})

describe('WhatsAppAiCampaignFailureService.onMessageFailed()', () => {
  it('marks the recipient and closes the conversation without a survey', async () => {
    arrange({ lastInboundAt: before })

    await WhatsAppAiCampaignFailureService.onMessageFailed(
      message,
      '131026: Message undeliverable',
    )

    expect(failSent).toHaveBeenCalledWith({
      conversationId: 'conv1',
      providerMessageId: 'wamid.1',
      errorMessage:
        'Número sem WhatsApp ou inválido. (131026: Message undeliverable)',
    })
    expect(close).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'conv1' }),
      expect.objectContaining({ source: 'AI_CAMPAIGN', attended: false }),
    )
  })

  it.each([
    ['has an agent', { assignedUserId: 'agent' }, true],
    ['got an answer after the send', { lastInboundAt: after }, true],
    ['is already closed', { status: 'CLOSED' as const }, true],
    ['was open before the campaign', {}, false],
  ])('keeps a conversation that %s', async (_name, conversation, opened) => {
    arrange(conversation, opened)
    await WhatsAppAiCampaignFailureService.onMessageFailed(message, null)
    expect(close).not.toHaveBeenCalled()
  })

  it('ignores messages that are not from a campaign', async () => {
    failSent.mockResolvedValue(ok(null))
    await WhatsAppAiCampaignFailureService.onMessageFailed(message, null)
    await WhatsAppAiCampaignFailureService.onMessageFailed(
      { ...message, type: 'TEXT' },
      null,
    )
    expect(failSent).toHaveBeenCalledTimes(1)
    expect(close).not.toHaveBeenCalled()
  })
})
