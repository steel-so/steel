import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeWhatsAppAiConfig } from '@/src/__tests__/factories/whatsapp-ai-config.factory'
import { createFakeWhatsAppConnection } from '@/src/__tests__/factories/whatsapp-connection.factory'
import { createFakeWhatsAppContact } from '@/src/__tests__/factories/whatsapp-contact.factory'
import {
  createFakeWhatsAppConversation,
  createFakeWhatsAppConversationWithPreview,
} from '@/src/__tests__/factories/whatsapp-conversation.factory'
import { createFakeWhatsAppGroupWithParticipants } from '@/src/__tests__/factories/whatsapp-group.factory'
import { createFakeWhatsAppGroupMessage } from '@/src/__tests__/factories/whatsapp-group-message.factory'
import { createFakeWhatsAppMessage } from '@/src/__tests__/factories/whatsapp-message.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'
import { fileCrmOutboundInConversation } from '@/src/services/whatsapp-crm-outbound.service'
import { SatisfactionSurveyService } from '../satisfaction-survey.service'

// Fire-and-forget webhook: the real emitter would outlive the test.
vi.mock('@/src/repositories/whatsapp-ai-campaign.repository', () => ({
  WhatsAppAiCampaignRepository: {
    markReplied: vi.fn(async () => ({ ok: true, value: 0 })),
  },
}))
vi.mock('@/src/services/satisfaction-survey.service', () => ({
  SatisfactionSurveyService: { handleInbound: vi.fn() },
}))
vi.mock('@/src/services/whatsapp-conversation-waiting', () => ({
  emitWhatsAppConversationWaiting: vi.fn(),
}))
vi.mock('@/src/services/whatsapp-notify', () => ({
  notifyWhatsAppUsers: vi.fn(async () => 0),
  notifyNewWhatsAppConversation: vi.fn(async () => 0),
  whatsAppConversationPath: (id: string) => `/zap?conversation=${id}`,
}))
vi.mock('@/src/services/whatsapp-usage.service', () => ({
  WhatsAppUsageService: {
    assertCanSend: vi.fn(async () => ({ ok: true, value: undefined })),
    record: vi.fn(async () => undefined),
  },
}))
vi.mock('@/src/services/whatsapp-sla.service', () => ({
  WhatsAppSlaService: {
    onInbound: vi.fn(async () => undefined),
    onOutbound: vi.fn(async () => undefined),
    onClosed: vi.fn(async () => undefined),
  },
}))
vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/repositories/whatsapp-ai-config.repository')
vi.mock('@/src/services/steel-agent-dispatcher', () => ({
  dispatchSteelAgentEvent: vi.fn(),
}))
vi.mock('@/src/services/crm-campaign-tracking.service')
vi.mock('@/src/services/crm-cadence-reply.service')
vi.mock('@/src/lib/crm-workflow/emit-hooks')
vi.mock('@/src/services/crm-newsletter-whatsapp-receipts.service', () => ({
  CrmNewsletterWhatsAppReceiptsService: { onWhatsAppStatus: vi.fn() },
}))
vi.mock('@/src/repositories/whatsapp-contact.repository')
vi.mock('@/src/repositories/whatsapp-conversation.repository')
vi.mock('@/src/repositories/whatsapp-conversation-event.repository')
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/src/repositories/whatsapp-group.repository')
vi.mock('@/src/repositories/whatsapp-group-message.repository')
vi.mock('@/src/repositories/whatsapp-message.repository')
vi.mock('@/src/lib/whatsapp/send', () => ({
  WhatsAppSend: { text: vi.fn() },
}))
vi.mock('@/src/lib/whatsapp/realtime', () => ({
  publishWhatsAppEvent: vi.fn(async () => undefined),
}))

vi.mock('@/src/services/whatsapp-chatbot-runtime.service', () => ({
  WhatsAppChatbotRuntimeService: { claimInbound: vi.fn() },
}))

const { mediaAdd, aiReplyAdd, sentimentAdd } = vi.hoisted(() => ({
  mediaAdd: vi.fn(async () => undefined),
  aiReplyAdd: vi.fn(async () => undefined),
  sentimentAdd: vi.fn(async () => undefined),
}))
vi.mock('@/src/lib/queue/queues', () => ({
  getWhatsappMediaQueue: vi.fn(() => ({ add: mediaAdd })),
  getWhatsappAiReplyQueue: vi.fn(() => ({ add: aiReplyAdd })),
  getWhatsappSentimentQueue: vi.fn(() => ({ add: sentimentAdd })),
}))

import { WhatsAppSend } from '@/src/lib/whatsapp/send'
import { WhatsAppAiCampaignRepository } from '@/src/repositories/whatsapp-ai-campaign.repository'
import { WhatsAppAiConfigRepository } from '@/src/repositories/whatsapp-ai-config.repository'
import { WhatsAppContactRepository } from '@/src/repositories/whatsapp-contact.repository'
import { WhatsAppConversationRepository } from '@/src/repositories/whatsapp-conversation.repository'
import { WhatsAppConversationEventRepository } from '@/src/repositories/whatsapp-conversation-event.repository'
import { WhatsAppGroupRepository } from '@/src/repositories/whatsapp-group.repository'
import { WhatsAppGroupMessageRepository } from '@/src/repositories/whatsapp-group-message.repository'
import { WhatsAppMessageRepository } from '@/src/repositories/whatsapp-message.repository'
import { CrmCadenceReplyService } from '@/src/services/crm-cadence-reply.service'
import { dispatchSteelAgentEvent } from '@/src/services/steel-agent-dispatcher'
import { WhatsAppChatbotRuntimeService } from '@/src/services/whatsapp-chatbot-runtime.service'
import { CrmNewsletterWhatsAppReceiptsService } from '../crm-newsletter-whatsapp-receipts.service'
import { emitWhatsAppConversationWaiting } from '../whatsapp-conversation-waiting'
import { notifyWhatsAppUsers } from '../whatsapp-notify'
import { WhatsAppSlaService } from '../whatsapp-sla.service'
import { WhatsAppUsageService } from '../whatsapp-usage.service'
import { WhatsAppWebhookService } from '../whatsapp-webhook.service'

vi.mock('@/src/services/whatsapp-crm-outbound.service', () => ({
  recordCrmOutbound: async () => undefined,
  fileCrmOutboundInConversation: vi.fn(async () => ({ ok: true, value: 0 })),
}))

const mockedAiConfigRepo = vi.mocked(WhatsAppAiConfigRepository)
const mockedContactRepo = vi.mocked(WhatsAppContactRepository)
const mockedConversationRepo = vi.mocked(WhatsAppConversationRepository)
const mockedEventRepo = vi.mocked(WhatsAppConversationEventRepository)
const mockedGroupRepo = vi.mocked(WhatsAppGroupRepository)
const mockedGroupMessageRepo = vi.mocked(WhatsAppGroupMessageRepository)
const mockedMessageRepo = vi.mocked(WhatsAppMessageRepository)
const mockedSend = vi.mocked(WhatsAppSend)
const mockedUsage = vi.mocked(WhatsAppUsageService)

const connection = createFakeWhatsAppConnection({
  id: 'conn1',
  workspaceId: 'ws1',
})

function baseInbound(
  overrides: Partial<
    Parameters<typeof WhatsAppWebhookService.ingestInboundMessage>[0]
  > = {},
) {
  return {
    connection,
    waId: '5511988887777',
    contactName: 'Maria Silva',
    providerMessageId: 'pm-new',
    type: 'TEXT' as const,
    text: 'Olá!',
    ...overrides,
  }
}

describe('WhatsAppWebhookService', () => {
  beforeEach(() => {
    vi.mocked(SatisfactionSurveyService.handleInbound).mockResolvedValue(
      ok({ handled: false }),
    )
    // Padrão: contato sem conversa fechada para reabrir.
    mockedConversationRepo.findLatestClosedByContact.mockResolvedValue(ok(null))
    // Padrão: a conversa fechada não foi fechada por um botão.
    mockedEventRepo.latestCloseSource.mockResolvedValue(ok('AGENT'))
    // Padrão: nenhum chatbot assume a mensagem.
    vi.mocked(WhatsAppChatbotRuntimeService.claimInbound).mockResolvedValue(
      ok({ engaged: false }),
    )
  })

  describe('visual chatbot (Z2)', () => {
    function arrangeNewConversation() {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      mockedContactRepo.upsertByWaId.mockResolvedValue(
        ok(createFakeWhatsAppContact({ id: 'contact1', workspaceId: 'ws1' })),
      )
      mockedAiConfigRepo.findByWorkspace.mockResolvedValue(
        ok(createFakeWhatsAppAiConfig({ workspaceId: 'ws1', active: true })),
      )
      mockedConversationRepo.findActiveByContact.mockResolvedValue(ok(null))
      const created = createFakeWhatsAppConversationWithPreview({
        id: 'conv1',
        workspaceId: 'ws1',
        contactId: 'contact1',
        aiActive: true,
      })
      mockedConversationRepo.create.mockResolvedValue(ok(created))
      mockedConversationRepo.findById.mockResolvedValue(ok(created))
      mockedMessageRepo.create.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ id: 'msg1', conversationId: 'conv1' })),
      )
    }

    beforeEach(() => {
      aiReplyAdd.mockClear()
      vi.mocked(WhatsAppChatbotRuntimeService.claimInbound).mockClear()
    })

    it('should open a new conversation on the routed team (site chat widget)', async () => {
      arrangeNewConversation()

      expectOk(
        await WhatsAppWebhookService.ingestInboundMessage(
          baseInbound({ routeTeamId: 'team1' }),
        ),
      )

      expect(mockedConversationRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ teamId: 'team1' }),
      )
    })

    it('should leave the team empty when the message is not routed', async () => {
      arrangeNewConversation()

      expectOk(await WhatsAppWebhookService.ingestInboundMessage(baseInbound()))

      expect(
        mockedConversationRepo.create.mock.lastCall?.[0],
      ).not.toHaveProperty('teamId')
    })

    it('should keep the AI quiet when a chatbot owns the message', async () => {
      arrangeNewConversation()
      vi.mocked(WhatsAppChatbotRuntimeService.claimInbound).mockResolvedValue(
        ok({ engaged: true }),
      )

      expectOk(await WhatsAppWebhookService.ingestInboundMessage(baseInbound()))

      expect(WhatsAppChatbotRuntimeService.claimInbound).toHaveBeenCalledWith(
        expect.objectContaining({
          messageId: 'msg1',
          text: 'Olá!',
          opening: true,
        }),
      )
      expect(aiReplyAdd).not.toHaveBeenCalled()
    })

    it('should hold the "conversation waiting" notice while a chatbot owns the message', async () => {
      arrangeNewConversation()
      vi.mocked(emitWhatsAppConversationWaiting).mockClear()
      vi.mocked(WhatsAppChatbotRuntimeService.claimInbound).mockResolvedValue(
        ok({ engaged: true }),
      )

      expectOk(await WhatsAppWebhookService.ingestInboundMessage(baseInbound()))

      expect(emitWhatsAppConversationWaiting).not.toHaveBeenCalled()
    })

    it('should still announce the waiting conversation when no chatbot takes it', async () => {
      arrangeNewConversation()
      vi.mocked(emitWhatsAppConversationWaiting).mockClear()

      expectOk(await WhatsAppWebhookService.ingestInboundMessage(baseInbound()))

      expect(emitWhatsAppConversationWaiting).toHaveBeenCalledWith(
        expect.objectContaining({ reason: 'new', actorId: null }),
      )
    })

    it('should let the AI answer when no chatbot takes the message', async () => {
      arrangeNewConversation()

      expectOk(await WhatsAppWebhookService.ingestInboundMessage(baseInbound()))

      expect(aiReplyAdd).toHaveBeenCalledTimes(1)
    })

    it('should not break the webhook when the chatbot claim fails', async () => {
      arrangeNewConversation()
      vi.mocked(WhatsAppChatbotRuntimeService.claimInbound).mockResolvedValue(
        err(databaseError('x')),
      )

      expectOk(await WhatsAppWebhookService.ingestInboundMessage(baseInbound()))

      expect(aiReplyAdd).toHaveBeenCalledTimes(1)
    })

    it('should not offer the message to the chatbot on a ServiceDesk connection', async () => {
      arrangeNewConversation()

      expectOk(
        await WhatsAppWebhookService.ingestInboundMessage(
          baseInbound({
            connection: { ...connection, module: 'SERVICE_DESK' },
          }),
        ),
      )

      expect(WhatsAppChatbotRuntimeService.claimInbound).not.toHaveBeenCalled()
    })
  })

  describe('closed conversation reopening', () => {
    function arrangeClosed(options: { aiConfigActive: boolean }) {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      mockedContactRepo.upsertByWaId.mockResolvedValue(
        ok(createFakeWhatsAppContact({ id: 'contact1', workspaceId: 'ws1' })),
      )
      mockedAiConfigRepo.findByWorkspace.mockResolvedValue(
        ok(
          createFakeWhatsAppAiConfig({
            workspaceId: 'ws1',
            active: options.aiConfigActive,
          }),
        ),
      )
      mockedConversationRepo.findActiveByContact.mockResolvedValue(ok(null))
      const closed = createFakeWhatsAppConversation({
        id: 'closed1',
        workspaceId: 'ws1',
        contactId: 'contact1',
        status: 'CLOSED',
        assignedUserId: 'agent1',
        aiActive: false,
        aiHandoff: true,
        closedAt: new Date(),
      })
      mockedConversationRepo.findLatestClosedByContact.mockResolvedValue(
        ok(closed),
      )
      mockedConversationRepo.update.mockResolvedValue(
        ok({ ...closed, status: 'IN_PROGRESS' }),
      )
      mockedEventRepo.create.mockResolvedValue(
        ok({
          id: 'ev1',
          workspaceId: 'ws1',
          conversationId: 'closed1',
          kind: 'REOPENED',
          source: 'CONTACT',
          actorUserId: null,
          reason: null,
          closeOutcome: null,
          closeStatusLabels: [],
          createdAt: new Date(),
        }),
      )
      mockedMessageRepo.create.mockResolvedValue(
        ok(
          createFakeWhatsAppMessage({ id: 'msg1', conversationId: 'closed1' }),
        ),
      )
      mockedConversationRepo.findById.mockResolvedValue(
        ok(createFakeWhatsAppConversationWithPreview({ id: 'closed1' })),
      )
    }

    it('should hand a reopened conversation without a team to the routed team', async () => {
      arrangeClosed({ aiConfigActive: true })

      expectOk(
        await WhatsAppWebhookService.ingestInboundMessage(
          baseInbound({ routeTeamId: 'team1' }),
        ),
      )

      expect(mockedConversationRepo.update).toHaveBeenCalledWith(
        'closed1',
        expect.objectContaining({ teamId: 'team1' }),
      )
    })

    it('should keep the team of a reopened conversation that already has one', async () => {
      arrangeClosed({ aiConfigActive: true })
      mockedConversationRepo.findLatestClosedByContact.mockResolvedValue(
        ok(
          createFakeWhatsAppConversation({
            id: 'closed1',
            workspaceId: 'ws1',
            contactId: 'contact1',
            status: 'CLOSED',
            teamId: 'team-old',
            closedAt: new Date(),
          }),
        ),
      )

      expectOk(
        await WhatsAppWebhookService.ingestInboundMessage(
          baseInbound({ routeTeamId: 'team1' }),
        ),
      )

      expect(
        mockedConversationRepo.update.mock.lastCall?.[1],
      ).not.toHaveProperty('teamId')
    })

    it.each([
      ['workspace AI on', true],
      ['workspace AI off', false],
    ])(
      'should keep the AI off when a button action closed the conversation (%s)',
      async (_label, aiConfigActive) => {
        arrangeClosed({ aiConfigActive })
        mockedEventRepo.latestCloseSource.mockResolvedValue(ok('BUTTON_ACTION'))

        expectOk(
          await WhatsAppWebhookService.ingestInboundMessage(baseInbound()),
        )

        expect(mockedConversationRepo.update).toHaveBeenCalledWith(
          'closed1',
          expect.objectContaining({
            status: 'IN_PROGRESS',
            aiActive: false,
            aiHandoff: true,
          }),
        )
      },
    )

    it('should still bring the AI back when a person closed the conversation', async () => {
      arrangeClosed({ aiConfigActive: true })
      mockedEventRepo.latestCloseSource.mockResolvedValue(ok('AGENT'))

      expectOk(await WhatsAppWebhookService.ingestInboundMessage(baseInbound()))

      expect(mockedConversationRepo.update).toHaveBeenCalledWith(
        'closed1',
        expect.objectContaining({ aiActive: true, aiHandoff: false }),
      )
    })

    it('should not break the reopening when the close source cannot be read', async () => {
      arrangeClosed({ aiConfigActive: true })
      mockedEventRepo.latestCloseSource.mockResolvedValue(
        err({ code: 'DATABASE_ERROR', message: 'x' } as never),
      )

      expectOk(await WhatsAppWebhookService.ingestInboundMessage(baseInbound()))

      expect(mockedConversationRepo.update).toHaveBeenCalledWith(
        'closed1',
        expect.objectContaining({ aiActive: true, aiHandoff: false }),
      )
    })

    it('should reopen the closed conversation instead of creating a new one', async () => {
      arrangeClosed({ aiConfigActive: true })

      expectOk(await WhatsAppWebhookService.ingestInboundMessage(baseInbound()))

      expect(dispatchSteelAgentEvent).toHaveBeenCalledWith(
        'ws1',
        'zap.message.received',
        expect.objectContaining({
          conversationId: 'closed1',
          contactId: 'contact1',
          type: 'TEXT',
          text: 'Olá!',
        }),
      )
      expect(mockedConversationRepo.create).not.toHaveBeenCalled()
      expect(mockedConversationRepo.update).toHaveBeenCalledWith(
        'closed1',
        expect.objectContaining({
          status: 'IN_PROGRESS',
          closedAt: null,
          closeReason: null,
          aiActive: true,
          aiHandoff: false,
          unreadCount: { increment: 1 },
          lastInboundAt: expect.any(Date),
        }),
      )
      expect(mockedEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          conversationId: 'closed1',
          kind: 'REOPENED',
          source: 'CONTACT',
          actorUserId: null,
        }),
      )
      expect(mockedMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ conversationId: 'closed1' }),
      )
      // Reaberta com a IA ligada no workspace: a IA volta a responder.
      expect(aiReplyAdd).toHaveBeenCalledWith(
        'generate-ai-reply',
        expect.objectContaining({ conversationId: 'closed1' }),
      )
      // A reopened conversation is a new attendance: counts in the month.
      expect(mockedUsage.record).toHaveBeenCalledWith('ws1', 'conversations')
      // Its agent still has it: it does not enter the queue.
      expect(emitWhatsAppConversationWaiting).not.toHaveBeenCalled()
      // A reopened conversation starts a new SLA cycle (ADR 0048).
      expect(WhatsAppSlaService.onInbound).toHaveBeenCalledWith({
        id: 'closed1',
        workspaceId: 'ws1',
        teamId: null,
        assignedUserId: 'agent1',
      })
    })

    it('should announce a reopened conversation without an agent as waiting', async () => {
      arrangeClosed({ aiConfigActive: false })
      const closed = createFakeWhatsAppConversation({
        id: 'closed1',
        workspaceId: 'ws1',
        contactId: 'contact1',
        status: 'CLOSED',
        assignedUserId: null,
      })
      const reopened = { ...closed, status: 'NEW' as const }
      mockedConversationRepo.findLatestClosedByContact.mockResolvedValue(
        ok(closed),
      )
      mockedConversationRepo.update.mockResolvedValue(ok(reopened))

      expectOk(await WhatsAppWebhookService.ingestInboundMessage(baseInbound()))

      expect(emitWhatsAppConversationWaiting).toHaveBeenCalledWith({
        conversation: reopened,
        contact: expect.objectContaining({ id: 'contact1' }),
        reason: 'reopened',
        actorId: null,
      })
    })

    it('should notify the assignee when a button-closed conversation is reopened by the contact', async () => {
      arrangeClosed({ aiConfigActive: true })
      mockedEventRepo.latestCloseSource.mockResolvedValue(ok('BUTTON_ACTION'))
      vi.mocked(notifyWhatsAppUsers).mockClear()

      expectOk(await WhatsAppWebhookService.ingestInboundMessage(baseInbound()))

      expect(notifyWhatsAppUsers).toHaveBeenCalledWith(
        expect.objectContaining({
          workspaceId: 'ws1',
          kind: 'WHATSAPP_AI_HANDOFF',
          userIds: ['agent1'],
          title:
            'Cliente respondeu depois de um atendimento encerrado por botão',
        }),
      )
    })

    it('should not notify the assignee when the conversation was closed by an agent', async () => {
      arrangeClosed({ aiConfigActive: true })
      mockedEventRepo.latestCloseSource.mockResolvedValue(ok('AGENT'))
      vi.mocked(notifyWhatsAppUsers).mockClear()

      expectOk(await WhatsAppWebhookService.ingestInboundMessage(baseInbound()))

      expect(notifyWhatsAppUsers).not.toHaveBeenCalled()
    })

    it('should leave a button-closed unassigned reopen to the queue notices', async () => {
      arrangeClosed({ aiConfigActive: false })
      mockedEventRepo.latestCloseSource.mockResolvedValue(ok('BUTTON_ACTION'))
      const closed = createFakeWhatsAppConversation({
        id: 'closed1',
        workspaceId: 'ws1',
        contactId: 'contact1',
        status: 'CLOSED',
        assignedUserId: null,
      })
      mockedConversationRepo.findLatestClosedByContact.mockResolvedValue(
        ok(closed),
      )
      mockedConversationRepo.update.mockResolvedValue(
        ok({ ...closed, status: 'NEW' as const }),
      )
      vi.mocked(notifyWhatsAppUsers).mockClear()

      expectOk(await WhatsAppWebhookService.ingestInboundMessage(baseInbound()))

      expect(notifyWhatsAppUsers).not.toHaveBeenCalled()
      expect(emitWhatsAppConversationWaiting).toHaveBeenCalledWith(
        expect.objectContaining({ reason: 'reopened' }),
      )
    })

    it('should reopen without AI when the workspace AI is off', async () => {
      arrangeClosed({ aiConfigActive: false })

      expectOk(await WhatsAppWebhookService.ingestInboundMessage(baseInbound()))

      expect(mockedConversationRepo.update).toHaveBeenCalledWith(
        'closed1',
        expect.objectContaining({ aiActive: false }),
      )
      expect(aiReplyAdd).not.toHaveBeenCalled()
    })

    it('should keep the AI on when reopening a campaign conversation and mark the reply', async () => {
      arrangeClosed({ aiConfigActive: false })
      const closed = createFakeWhatsAppConversation({
        id: 'closed1',
        workspaceId: 'ws1',
        contactId: 'contact1',
        status: 'CLOSED',
        aiCampaignId: 'cp1',
      })
      mockedConversationRepo.findLatestClosedByContact.mockResolvedValue(
        ok(closed),
      )

      expectOk(await WhatsAppWebhookService.ingestInboundMessage(baseInbound()))

      expect(mockedConversationRepo.update).toHaveBeenCalledWith(
        'closed1',
        expect.objectContaining({ aiActive: true }),
      )
      expect(aiReplyAdd).toHaveBeenCalledWith(
        'generate-ai-reply',
        expect.objectContaining({ conversationId: 'closed1' }),
      )
      expect(WhatsAppAiCampaignRepository.markReplied).toHaveBeenCalledWith(
        'closed1',
        expect.any(Date),
      )
    })

    it('should stop the sales cadences of the contact that answered', async () => {
      arrangeClosed({ aiConfigActive: false })

      expectOk(
        await WhatsAppWebhookService.ingestInboundMessage(
          baseInbound({ waId: '5511988887777' }),
        ),
      )

      expect(CrmCadenceReplyService.onWhatsAppReply).toHaveBeenCalledWith(
        'ws1',
        expect.any(String),
      )
    })

    it('should emit the reply and button automation triggers for an inbound message', async () => {
      const { emitWhatsAppInboundTriggers } = await import(
        '@/src/lib/crm-workflow/emit-hooks'
      )
      arrangeClosed({ aiConfigActive: false })

      expectOk(
        await WhatsAppWebhookService.ingestInboundMessage(
          baseInbound({ text: 'Quero saber mais' }),
        ),
      )

      expect(emitWhatsAppInboundTriggers).toHaveBeenCalledWith(
        expect.objectContaining({
          workspaceId: 'ws1',
          conversationId: 'closed1',
          type: 'TEXT',
          text: 'Quero saber mais',
        }),
      )
    })

    it('should reopen a closed conversation when the agent writes from the phone', async () => {
      arrangeClosed({ aiConfigActive: true })

      expectOk(
        await WhatsAppWebhookService.ingestOutboundDeviceMessage(baseInbound()),
      )

      expect(mockedConversationRepo.create).not.toHaveBeenCalled()
      expect(mockedConversationRepo.update).toHaveBeenCalledWith(
        'closed1',
        expect.objectContaining({ aiActive: false, aiHandoff: true }),
      )
      expect(mockedEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'REOPENED', source: 'AGENT' }),
      )
    })
  })

  describe('ingestInboundMessage() — blocked contacts (zap-block-contacts)', () => {
    it.each([
      ['Z-API', connection],
      [
        'Meta',
        createFakeWhatsAppConnection({
          id: 'conn-meta',
          workspaceId: 'ws1',
          provider: 'META',
        }),
      ],
    ])(
      'should drop a message from a contact blocked on the %s number before anything else',
      async (_provider, line) => {
        const { WhatsAppContactBlockRepository } = await import(
          '@/src/repositories/whatsapp-contact-block.repository'
        )
        const blocks = vi.mocked(WhatsAppContactBlockRepository)
        mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
        blocks.findActive.mockResolvedValueOnce(
          ok({ id: 'blk1', providerStatus: 'APPLIED' } as never),
        )

        expectOk(
          await WhatsAppWebhookService.ingestInboundMessage(
            baseInbound({ connection: line, bsuid: 'BR.1' }),
          ),
        )

        expect(blocks.findActive).toHaveBeenCalledWith(line.id, [
          '5511988887777',
          '551188887777',
          'BR.1',
        ])
        expect(blocks.recordDropped).toHaveBeenCalledWith(
          'blk1',
          expect.any(Date),
        )
        expect(mockedContactRepo.upsertByWaId).not.toHaveBeenCalled()
        expect(SatisfactionSurveyService.handleInbound).not.toHaveBeenCalled()
        expect(mockedConversationRepo.create).not.toHaveBeenCalled()
        expect(mockedConversationRepo.update).not.toHaveBeenCalled()
        expect(mockedMessageRepo.create).not.toHaveBeenCalled()
        expect(aiReplyAdd).not.toHaveBeenCalled()
        expect(
          WhatsAppChatbotRuntimeService.claimInbound,
        ).not.toHaveBeenCalled()
        expect(notifyWhatsAppUsers).not.toHaveBeenCalled()
      },
    )

    it('should never screen a ServiceDesk number', async () => {
      const { WhatsAppContactBlockRepository } = await import(
        '@/src/repositories/whatsapp-contact-block.repository'
      )
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      mockedContactRepo.upsertByWaId.mockResolvedValue(
        err(databaseError('stop here')),
      )
      await WhatsAppWebhookService.ingestInboundMessage(
        baseInbound({
          connection: createFakeWhatsAppConnection({
            id: 'conn-sd',
            workspaceId: 'ws1',
            module: 'SERVICE_DESK',
          }),
        }),
      )
      expect(
        vi.mocked(WhatsAppContactBlockRepository).findActive,
      ).not.toHaveBeenCalled()
      expect(mockedContactRepo.upsertByWaId).toHaveBeenCalled()
    })
  })

  describe('ingestInboundMessage()', () => {
    it('should be a no-op when the message was already ingested (dedupe)', async () => {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ providerMessageId: 'pm-new' })),
      )

      const result = await WhatsAppWebhookService.ingestInboundMessage(
        baseInbound(),
      )

      expectOk(result)
      expect(mockedContactRepo.upsertByWaId).not.toHaveBeenCalled()
    })

    it('should stop at a satisfaction survey answer without touching conversations', async () => {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      mockedContactRepo.upsertByWaId.mockResolvedValue(
        ok(createFakeWhatsAppContact({ id: 'contact1' })),
      )
      vi.mocked(SatisfactionSurveyService.handleInbound).mockResolvedValue(
        ok({ handled: true }),
      )

      expectOk(
        await WhatsAppWebhookService.ingestInboundMessage(
          baseInbound({ text: '9' }),
        ),
      )
      expect(mockedMessageRepo.create).not.toHaveBeenCalled()
      expect(mockedConversationRepo.findActiveByContact).not.toHaveBeenCalled()
    })

    it('should go on as a normal message when the survey lookup fails', async () => {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      mockedContactRepo.upsertByWaId.mockResolvedValue(
        ok(createFakeWhatsAppContact({ id: 'contact1' })),
      )
      vi.mocked(SatisfactionSurveyService.handleInbound).mockResolvedValue(
        err(databaseError()),
      )
      mockedAiConfigRepo.findByWorkspace.mockResolvedValue(ok(null))
      mockedConversationRepo.findActiveByContact.mockResolvedValue(ok(null))
      mockedConversationRepo.create.mockResolvedValue(
        ok(createFakeWhatsAppConversation({ id: 'conv-new' })),
      )
      mockedMessageRepo.create.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ id: 'msg1' })),
      )

      expectOk(await WhatsAppWebhookService.ingestInboundMessage(baseInbound()))
      expect(mockedMessageRepo.create).toHaveBeenCalled()
    })

    it('should file the CRM messages sent to the number into the conversation before the AI answers', async () => {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      mockedContactRepo.upsertByWaId.mockResolvedValue(
        ok(createFakeWhatsAppContact({ id: 'contact1', workspaceId: 'ws1' })),
      )
      mockedAiConfigRepo.findByWorkspace.mockResolvedValue(
        ok(createFakeWhatsAppAiConfig({ workspaceId: 'ws1', active: true })),
      )
      mockedConversationRepo.findActiveByContact.mockResolvedValue(ok(null))
      mockedConversationRepo.findLatestClosedByContact.mockResolvedValue(
        ok(null),
      )
      const created = createFakeWhatsAppConversationWithPreview({
        id: 'conv1',
        workspaceId: 'ws1',
        contactId: 'contact1',
        aiActive: true,
      })
      mockedConversationRepo.create.mockResolvedValue(ok(created))
      mockedConversationRepo.findById.mockResolvedValue(ok(created))
      mockedMessageRepo.create.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ conversationId: 'conv1' })),
      )

      expectOk(await WhatsAppWebhookService.ingestInboundMessage(baseInbound()))

      expect(fileCrmOutboundInConversation).toHaveBeenCalledWith({
        workspaceId: 'ws1',
        waId: baseInbound().waId,
        conversationId: 'conv1',
      })
    })

    it('should create a new conversation with AI active when the workspace AI config is active', async () => {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      const contact = createFakeWhatsAppContact({
        id: 'contact1',
        waId: '5511988887777',
      })
      mockedContactRepo.upsertByWaId.mockResolvedValue(ok(contact))
      mockedAiConfigRepo.findByWorkspace.mockResolvedValue(
        ok(createFakeWhatsAppAiConfig({ active: true })),
      )
      mockedConversationRepo.findActiveByContact.mockResolvedValue(ok(null))
      const created = createFakeWhatsAppConversationWithPreview({
        id: 'conv1',
        contactId: 'contact1',
        aiActive: true,
        assignedUserId: null,
      })
      mockedConversationRepo.create.mockResolvedValue(ok(created))
      mockedConversationRepo.findById.mockResolvedValue(ok(created))
      mockedMessageRepo.create.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ conversationId: 'conv1' })),
      )

      const result = await WhatsAppWebhookService.ingestInboundMessage(
        baseInbound(),
      )

      expectOk(result)
      // The queue clock starts with the conversation (ADR 0047).
      expect(mockedConversationRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          aiActive: true,
          status: 'NEW',
          queuedAt: expect.any(Date),
          unassignedReminderAt: null,
        }),
      )
      // Inbound is counted but never blocked by the monthly limit.
      expect(mockedUsage.record).toHaveBeenCalledWith('ws1', 'conversations')
      expect(mockedUsage.assertCanSend).not.toHaveBeenCalled()
      expect(aiReplyAdd).toHaveBeenCalledWith(
        'generate-ai-reply',
        expect.objectContaining({ conversationId: 'conv1' }),
      )
      expect(sentimentAdd).toHaveBeenCalledWith(
        'analyze-message',
        expect.objectContaining({ messageId: expect.any(String) }),
      )
      expect(WhatsAppSlaService.onInbound).toHaveBeenCalledWith({
        id: 'conv1',
        workspaceId: 'ws1',
        teamId: null,
        assignedUserId: null,
      })
      // A brand-new conversation lands in the queue.
      expect(emitWhatsAppConversationWaiting).toHaveBeenCalledWith({
        conversation: created,
        contact,
        reason: 'new',
        actorId: null,
      })
    })

    describe('LGPD opt-out keyword', () => {
      function mockInboundPipeline(
        contact = createFakeWhatsAppContact({ id: 'contact1' }),
      ) {
        mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
        mockedContactRepo.upsertByWaId.mockResolvedValue(ok(contact))
        mockedContactRepo.setBroadcastOptOut.mockResolvedValue(
          ok({ ...contact, broadcastOptedOutAt: new Date() }),
        )
        mockedAiConfigRepo.findByWorkspace.mockResolvedValue(
          ok(createFakeWhatsAppAiConfig({ active: true })),
        )
        mockedConversationRepo.findActiveByContact.mockResolvedValue(ok(null))
        const created = createFakeWhatsAppConversationWithPreview({
          id: 'conv1',
          contactId: 'contact1',
          aiActive: true,
        })
        mockedConversationRepo.create.mockResolvedValue(ok(created))
        mockedConversationRepo.findById.mockResolvedValue(ok(created))
        mockedConversationRepo.update.mockResolvedValue(ok(created))
        mockedMessageRepo.create.mockResolvedValue(
          ok(createFakeWhatsAppMessage({ conversationId: 'conv1' })),
        )
        mockedSend.text.mockResolvedValue(ok({ providerMessageId: 'wamid.x' }))
      }

      it('should opt the contact out, confirm and skip the AI reply', async () => {
        mockInboundPipeline()

        expectOk(
          await WhatsAppWebhookService.ingestInboundMessage(
            baseInbound({ text: '  Sáir! ' }),
          ),
        )

        expect(mockedContactRepo.setBroadcastOptOut).toHaveBeenCalledWith(
          'contact1',
          { at: expect.any(Date), source: 'KEYWORD' },
        )
        // Compliance reply: always sent, never metered.
        expect(mockedSend.text).toHaveBeenCalledWith(
          connection,
          {
            to: '5511988887777',
            text: expect.stringMatching(/não receberá mais/),
          },
          { unmetered: true },
        )
        expect(mockedMessageRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({ direction: 'OUT', status: 'SENT' }),
        )
        expect(aiReplyAdd).not.toHaveBeenCalled()
      })

      it('should not re-record an opt-out for a contact already opted out', async () => {
        const at = new Date('2026-01-01T00:00:00.000Z')
        mockInboundPipeline(
          createFakeWhatsAppContact({
            id: 'contact1',
            broadcastOptedOutAt: at,
            broadcastOptOutSource: 'ADMIN',
          }),
        )

        expectOk(
          await WhatsAppWebhookService.ingestInboundMessage(
            baseInbound({ text: 'STOP' }),
          ),
        )

        expect(mockedContactRepo.setBroadcastOptOut).not.toHaveBeenCalled()
        expect(mockedSend.text).toHaveBeenCalledTimes(1)
      })

      it('should not treat a bare CANCELAR (e.g. reply to a reminder) as opt-out', async () => {
        mockInboundPipeline()

        expectOk(
          await WhatsAppWebhookService.ingestInboundMessage(
            baseInbound({ text: 'Cancelar' }),
          ),
        )

        expect(mockedContactRepo.setBroadcastOptOut).not.toHaveBeenCalled()
        expect(mockedSend.text).not.toHaveBeenCalled()
      })

      it('should not treat a sentence containing the keyword as opt-out', async () => {
        mockInboundPipeline()

        expectOk(
          await WhatsAppWebhookService.ingestInboundMessage(
            baseInbound({ text: 'quero cancelar minha consulta' }),
          ),
        )

        expect(mockedContactRepo.setBroadcastOptOut).not.toHaveBeenCalled()
        expect(mockedSend.text).not.toHaveBeenCalled()
        expect(aiReplyAdd).toHaveBeenCalled()
      })
    })

    it('should not enqueue sentiment analysis for a text-less message', async () => {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      mockedContactRepo.upsertByWaId.mockResolvedValue(
        ok(createFakeWhatsAppContact({ id: 'contact1' })),
      )
      mockedAiConfigRepo.findByWorkspace.mockResolvedValue(ok(null))
      mockedConversationRepo.findActiveByContact.mockResolvedValue(ok(null))
      const created = createFakeWhatsAppConversationWithPreview({
        id: 'conv1',
        contactId: 'contact1',
      })
      mockedConversationRepo.create.mockResolvedValue(ok(created))
      mockedConversationRepo.findById.mockResolvedValue(ok(created))
      mockedMessageRepo.create.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ conversationId: 'conv1', text: null })),
      )

      await WhatsAppWebhookService.ingestInboundMessage(
        baseInbound({ text: undefined, type: 'IMAGE', rawMediaUrl: 'x' }),
      )

      expect(sentimentAdd).not.toHaveBeenCalled()
    })

    it('should not enqueue an AI reply when the workspace has no AI config', async () => {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      mockedContactRepo.upsertByWaId.mockResolvedValue(
        ok(createFakeWhatsAppContact({ id: 'contact1' })),
      )
      mockedAiConfigRepo.findByWorkspace.mockResolvedValue(ok(null))
      mockedConversationRepo.findActiveByContact.mockResolvedValue(ok(null))
      const created = createFakeWhatsAppConversationWithPreview({
        id: 'conv1',
        aiActive: false,
      })
      mockedConversationRepo.create.mockResolvedValue(ok(created))
      mockedConversationRepo.findById.mockResolvedValue(ok(created))
      mockedMessageRepo.create.mockResolvedValue(
        ok(createFakeWhatsAppMessage()),
      )

      await WhatsAppWebhookService.ingestInboundMessage(baseInbound())

      expect(aiReplyAdd).not.toHaveBeenCalled()
    })

    it('should re-activate the AI on an existing conversation that was never explicitly handed off', async () => {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      mockedContactRepo.upsertByWaId.mockResolvedValue(
        ok(createFakeWhatsAppContact({ id: 'contact1' })),
      )
      mockedAiConfigRepo.findByWorkspace.mockResolvedValue(
        ok(createFakeWhatsAppAiConfig({ active: true })),
      )
      const existing = createFakeWhatsAppConversationWithPreview({
        id: 'conv1',
        aiActive: false,
        aiHandoff: false,
        assignedUserId: null,
      })
      mockedConversationRepo.findActiveByContact.mockResolvedValue(ok(existing))
      mockedConversationRepo.update.mockResolvedValue(ok(existing))
      mockedConversationRepo.findById.mockResolvedValue(ok(existing))
      mockedMessageRepo.create.mockResolvedValue(
        ok(createFakeWhatsAppMessage()),
      )

      await WhatsAppWebhookService.ingestInboundMessage(baseInbound())

      expect(mockedConversationRepo.update).toHaveBeenCalledWith(
        'conv1',
        expect.objectContaining({ aiActive: true }),
      )
      expect(aiReplyAdd).toHaveBeenCalled()
      // Already open: no new "waiting" event per message.
      expect(emitWhatsAppConversationWaiting).not.toHaveBeenCalled()
      // Every inbound message asks the SLA to open a cycle if none is open.
      expect(WhatsAppSlaService.onInbound).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'conv1' }),
      )
    })

    it('should NOT re-activate the AI once a human has explicitly taken over (aiHandoff)', async () => {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      mockedContactRepo.upsertByWaId.mockResolvedValue(
        ok(createFakeWhatsAppContact({ id: 'contact1' })),
      )
      mockedAiConfigRepo.findByWorkspace.mockResolvedValue(
        ok(createFakeWhatsAppAiConfig({ active: true })),
      )
      const existing = createFakeWhatsAppConversationWithPreview({
        id: 'conv1',
        aiActive: false,
        aiHandoff: true,
      })
      mockedConversationRepo.findActiveByContact.mockResolvedValue(ok(existing))
      mockedConversationRepo.update.mockResolvedValue(ok(existing))
      mockedConversationRepo.findById.mockResolvedValue(ok(existing))
      mockedMessageRepo.create.mockResolvedValue(
        ok(createFakeWhatsAppMessage()),
      )

      await WhatsAppWebhookService.ingestInboundMessage(baseInbound())

      expect(mockedConversationRepo.update).toHaveBeenCalledWith(
        'conv1',
        expect.objectContaining({ aiActive: false }),
      )
      expect(aiReplyAdd).not.toHaveBeenCalled()
    })

    it('should NOT re-activate the AI on a conversation assigned to a person', async () => {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      mockedContactRepo.upsertByWaId.mockResolvedValue(
        ok(createFakeWhatsAppContact({ id: 'contact1' })),
      )
      mockedAiConfigRepo.findByWorkspace.mockResolvedValue(
        ok(createFakeWhatsAppAiConfig({ active: true })),
      )
      const existing = createFakeWhatsAppConversationWithPreview({
        id: 'conv1',
        aiActive: false,
        aiHandoff: false,
        assignedUserId: 'user1',
      })
      mockedConversationRepo.findActiveByContact.mockResolvedValue(ok(existing))
      mockedConversationRepo.update.mockResolvedValue(ok(existing))
      mockedConversationRepo.findById.mockResolvedValue(ok(existing))
      mockedMessageRepo.create.mockResolvedValue(
        ok(createFakeWhatsAppMessage()),
      )

      await WhatsAppWebhookService.ingestInboundMessage(baseInbound())

      expect(mockedConversationRepo.update).toHaveBeenCalledWith(
        'conv1',
        expect.objectContaining({ aiActive: false }),
      )
      expect(aiReplyAdd).not.toHaveBeenCalled()
    })

    it('should enqueue a media download job for messages with a raw media reference', async () => {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      mockedContactRepo.upsertByWaId.mockResolvedValue(
        ok(createFakeWhatsAppContact({ id: 'contact1' })),
      )
      mockedAiConfigRepo.findByWorkspace.mockResolvedValue(ok(null))
      mockedConversationRepo.findActiveByContact.mockResolvedValue(ok(null))
      const created = createFakeWhatsAppConversationWithPreview({ id: 'conv1' })
      mockedConversationRepo.create.mockResolvedValue(ok(created))
      mockedConversationRepo.findById.mockResolvedValue(ok(created))
      const message = createFakeWhatsAppMessage({
        id: 'msg1',
        type: 'IMAGE',
        mediaUrl: 'raw-provider-url',
      })
      mockedMessageRepo.create.mockResolvedValue(ok(message))

      await WhatsAppWebhookService.ingestInboundMessage(
        baseInbound({ type: 'IMAGE', rawMediaUrl: 'raw-provider-url' }),
      )

      expect(mediaAdd).toHaveBeenCalledWith(
        'download-inbound-media',
        expect.objectContaining({ messageId: 'msg1' }),
      )
    })

    it('should resolve a quoted provider message id to our internal replyToMessageId', async () => {
      mockedMessageRepo.findByProviderMessageId.mockImplementation(
        async (providerMessageId: string) => {
          if (providerMessageId === 'pm-new') return ok(null)
          if (providerMessageId === 'pm-quoted') {
            return ok(createFakeWhatsAppMessage({ id: 'quoted-internal-id' }))
          }
          return ok(null)
        },
      )
      mockedContactRepo.upsertByWaId.mockResolvedValue(
        ok(createFakeWhatsAppContact({ id: 'contact1' })),
      )
      mockedAiConfigRepo.findByWorkspace.mockResolvedValue(ok(null))
      mockedConversationRepo.findActiveByContact.mockResolvedValue(ok(null))
      const created = createFakeWhatsAppConversationWithPreview({ id: 'conv1' })
      mockedConversationRepo.create.mockResolvedValue(ok(created))
      mockedConversationRepo.findById.mockResolvedValue(ok(created))
      mockedMessageRepo.create.mockResolvedValue(
        ok(createFakeWhatsAppMessage()),
      )

      await WhatsAppWebhookService.ingestInboundMessage(
        baseInbound({ quotedProviderMessageId: 'pm-quoted' }),
      )

      expect(mockedMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ replyToMessageId: 'quoted-internal-id' }),
      )
    })
  })

  describe('ingestOutboundDeviceMessage()', () => {
    it('should be a no-op when the message was already ingested (dedupe)', async () => {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ providerMessageId: 'pm-new' })),
      )

      const result = await WhatsAppWebhookService.ingestOutboundDeviceMessage(
        baseInbound(),
      )

      expectOk(result)
      expect(mockedContactRepo.upsertByWaId).not.toHaveBeenCalled()
    })

    it('should persist the message as OUT and hand off from AI on an existing conversation', async () => {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      mockedContactRepo.upsertByWaId.mockResolvedValue(
        ok(createFakeWhatsAppContact({ id: 'contact1' })),
      )
      const existing = createFakeWhatsAppConversationWithPreview({
        id: 'conv1',
        aiActive: true,
        aiHandoff: false,
      })
      mockedConversationRepo.findActiveByContact.mockResolvedValue(ok(existing))
      mockedConversationRepo.update.mockResolvedValue(ok(existing))
      mockedConversationRepo.findById.mockResolvedValue(ok(existing))
      mockedMessageRepo.create.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ conversationId: 'conv1' })),
      )

      await WhatsAppWebhookService.ingestOutboundDeviceMessage(baseInbound())

      expect(mockedConversationRepo.update).toHaveBeenCalledWith(
        'conv1',
        expect.objectContaining({ aiActive: false, aiHandoff: true }),
      )
      expect(mockedMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ direction: 'OUT', status: 'SENT' }),
      )
      expect(aiReplyAdd).not.toHaveBeenCalled()
      // A person answering from the phone is a human response.
      expect(WhatsAppSlaService.onOutbound).toHaveBeenCalledWith({
        workspaceId: 'ws1',
        conversationId: 'conv1',
        senderUserId: null,
        byAi: false,
      })
      expect(WhatsAppSlaService.onInbound).not.toHaveBeenCalled()
    })

    it('should create a new conversation already handed off when none exists', async () => {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      mockedContactRepo.upsertByWaId.mockResolvedValue(
        ok(createFakeWhatsAppContact({ id: 'contact1' })),
      )
      mockedConversationRepo.findActiveByContact.mockResolvedValue(ok(null))
      const created = createFakeWhatsAppConversationWithPreview({
        id: 'conv1',
        aiActive: false,
        aiHandoff: true,
      })
      mockedConversationRepo.create.mockResolvedValue(ok(created))
      mockedConversationRepo.findById.mockResolvedValue(ok(created))
      mockedMessageRepo.create.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ conversationId: 'conv1' })),
      )

      await WhatsAppWebhookService.ingestOutboundDeviceMessage(baseInbound())

      expect(mockedConversationRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          aiActive: false,
          aiHandoff: true,
          unreadCount: 0,
        }),
      )
      expect(mockedUsage.record).toHaveBeenCalledWith('ws1', 'conversations')
    })

    it('should not count ServiceDesk conversations in the Communication usage', async () => {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      mockedContactRepo.upsertByWaId.mockResolvedValue(
        ok(createFakeWhatsAppContact({ id: 'contact1' })),
      )
      mockedConversationRepo.findActiveByContact.mockResolvedValue(ok(null))
      const created = createFakeWhatsAppConversationWithPreview({ id: 'conv1' })
      mockedConversationRepo.create.mockResolvedValue(ok(created))
      mockedConversationRepo.findById.mockResolvedValue(ok(created))
      mockedMessageRepo.create.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ conversationId: 'conv1' })),
      )

      await WhatsAppWebhookService.ingestOutboundDeviceMessage(
        baseInbound({
          connection: createFakeWhatsAppConnection({
            id: 'sd-conn',
            workspaceId: 'ws1',
            module: 'SERVICE_DESK',
          }),
        }),
      )

      expect(mockedConversationRepo.create).toHaveBeenCalled()
      expect(mockedUsage.record).not.toHaveBeenCalled()
    })
  })

  describe('ingestOutboundEdit()', () => {
    const { connection } = baseInbound()
    const edit = (text: string) =>
      WhatsAppWebhookService.ingestOutboundEdit({
        connection,
        providerMessageId: 'pm1',
        text,
      })
    const stored = createFakeWhatsAppMessage({
      id: 'msg1',
      workspaceId: connection.workspaceId,
      direction: 'OUT',
      text: 'Bom dai',
    })

    it('should update the text of the existing message', async () => {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(stored))
      mockedMessageRepo.update.mockResolvedValue(ok(stored))

      expectOk(await edit('Bom dia'))

      expect(mockedMessageRepo.update).toHaveBeenCalledWith('msg1', {
        text: 'Bom dia',
        editedAt: expect.any(Date),
      })
    })

    it.each([
      ['the echo of an edit made in Steel', stored],
      ['an unknown message', null],
      ['a message of another workspace', { ...stored, workspaceId: 'other' }],
    ])('should change nothing for %s', async (_name, message) => {
      mockedMessageRepo.findByProviderMessageId.mockResolvedValue(ok(message))

      expectOk(await edit(message === stored ? 'Bom dai' : 'Bom dia'))

      expect(mockedMessageRepo.update).not.toHaveBeenCalled()
      expect(mockedMessageRepo.create).not.toHaveBeenCalled()
    })
  })

  describe('ingestInboundReaction()', () => {
    it('should be a no-op when the message is unknown', async () => {
      mockedMessageRepo.updateReactionByProviderMessageId.mockResolvedValue(
        ok(null),
      )

      const result = await WhatsAppWebhookService.ingestInboundReaction({
        providerMessageId: 'unknown',
        emoji: '👍',
      })

      expectOk(result)
    })

    it('should persist the reaction as coming from the contact', async () => {
      const updated = createFakeWhatsAppMessage({
        reactionEmoji: '👍',
        reactedByContact: true,
      })
      mockedMessageRepo.updateReactionByProviderMessageId.mockResolvedValue(
        ok(updated),
      )

      const result = await WhatsAppWebhookService.ingestInboundReaction({
        providerMessageId: updated.providerMessageId ?? '',
        emoji: '👍',
      })

      expectOk(result)
      expect(
        mockedMessageRepo.updateReactionByProviderMessageId,
      ).toHaveBeenCalledWith(updated.providerMessageId, {
        emoji: '👍',
        reactedByContact: true,
      })
    })
  })

  describe('ingestStatusUpdate()', () => {
    it('should be a no-op when the message is unknown', async () => {
      mockedMessageRepo.updateStatusByProviderMessageId.mockResolvedValue(
        ok(null),
      )

      const result = await WhatsAppWebhookService.ingestStatusUpdate({
        providerMessageId: 'unknown',
        status: 'DELIVERED',
      })

      expectOk(result)
    })

    it('should emit the delivered/read automation trigger for a chat message', async () => {
      const { emitWhatsAppStatusTrigger } = await import(
        '@/src/lib/crm-workflow/emit-hooks'
      )
      const updated = createFakeWhatsAppMessage({ status: 'READ' })
      mockedMessageRepo.updateStatusByProviderMessageId.mockResolvedValue(
        ok(updated),
      )

      expectOk(
        await WhatsAppWebhookService.ingestStatusUpdate({
          providerMessageId: updated.providerMessageId ?? '',
          status: 'READ',
        }),
      )

      expect(emitWhatsAppStatusTrigger).toHaveBeenCalledWith(updated, 'READ')
    })

    it('should not emit the automation trigger for an unknown message or a ServiceDesk number', async () => {
      const { emitWhatsAppStatusTrigger } = await import(
        '@/src/lib/crm-workflow/emit-hooks'
      )
      mockedMessageRepo.updateStatusByProviderMessageId.mockResolvedValue(
        ok(null),
      )
      expectOk(
        await WhatsAppWebhookService.ingestStatusUpdate({
          providerMessageId: 'unknown',
          status: 'DELIVERED',
        }),
      )

      mockedMessageRepo.updateStatusByProviderMessageId.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ status: 'DELIVERED' })),
      )
      expectOk(
        await WhatsAppWebhookService.ingestStatusUpdate({
          providerMessageId: 'sd',
          status: 'DELIVERED',
          module: 'SERVICE_DESK',
        }),
      )

      expect(emitWhatsAppStatusTrigger).not.toHaveBeenCalled()
    })

    it('should update the message status when found', async () => {
      const updated = createFakeWhatsAppMessage({ status: 'READ' })
      mockedMessageRepo.updateStatusByProviderMessageId.mockResolvedValue(
        ok(updated),
      )

      const result = await WhatsAppWebhookService.ingestStatusUpdate({
        providerMessageId: updated.providerMessageId ?? '',
        status: 'READ',
      })

      expectOk(result)
    })

    it('should hand the provider failure detail to the message repository', async () => {
      mockedMessageRepo.updateStatusByProviderMessageId.mockResolvedValue(
        ok(null),
      )

      expectOk(
        await WhatsAppWebhookService.ingestStatusUpdate({
          providerMessageId: 'wamid.fail',
          status: 'FAILED',
          error: '131047: Re-engagement message',
        }),
      )

      expect(
        mockedMessageRepo.updateStatusByProviderMessageId,
      ).toHaveBeenCalledWith(
        'wamid.fail',
        'FAILED',
        '131047: Re-engagement message',
      )
    })

    it('should hand every status to the newsletter receipts (nl3)', async () => {
      mockedMessageRepo.updateStatusByProviderMessageId.mockResolvedValue(
        ok(null),
      )

      const result = await WhatsAppWebhookService.ingestStatusUpdate({
        providerMessageId: 'wamid.nl',
        status: 'FAILED',
        error: '131026: Message undeliverable',
      })

      expectOk(result)
      expect(
        CrmNewsletterWhatsAppReceiptsService.onWhatsAppStatus,
      ).toHaveBeenCalledWith({
        providerMessageId: 'wamid.nl',
        status: 'FAILED',
        at: expect.any(Date),
        error: '131026: Message undeliverable',
      })
    })

    it('should zero the ledger entry of a failed message (zap-spend-cap)', async () => {
      const { WhatsAppSpendCapRepository } = await import(
        '@/src/repositories/whatsapp-spend-cap.repository'
      )
      mockedMessageRepo.updateStatusByProviderMessageId.mockResolvedValue(
        ok(null),
      )

      expectOk(
        await WhatsAppWebhookService.ingestStatusUpdate({
          providerMessageId: 'wamid.paid',
          status: 'FAILED',
        }),
      )
      expectOk(
        await WhatsAppWebhookService.ingestStatusUpdate({
          providerMessageId: 'wamid.ok',
          status: 'DELIVERED',
        }),
      )

      expect(
        vi.mocked(WhatsAppSpendCapRepository).reverseFailedEntries,
      ).toHaveBeenCalledTimes(1)
      expect(
        vi.mocked(WhatsAppSpendCapRepository).reverseFailedEntries,
      ).toHaveBeenCalledWith('wamid.paid', expect.any(Date))
    })
  })

  describe('ingestInboundGroupMessage()', () => {
    it('should persist the message against an existing group', async () => {
      mockedGroupMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      const group = createFakeWhatsAppGroupWithParticipants({
        id: 'g1',
        groupJid: '120363000000000000-group',
      })
      mockedGroupRepo.findByGroupJid.mockResolvedValue(ok(group))
      const created = createFakeWhatsAppGroupMessage({
        groupId: 'g1',
        senderWaId: '5511988887777',
        senderName: 'Maria',
      })
      mockedGroupMessageRepo.create.mockResolvedValue(ok(created))
      mockedGroupRepo.update.mockResolvedValue(ok(group))

      const result = await WhatsAppWebhookService.ingestInboundGroupMessage({
        connection,
        groupJid: '120363000000000000-group',
        senderWaId: '5511988887777',
        senderName: 'Maria',
        providerMessageId: 'pm-group-1',
        type: 'TEXT',
        text: 'Bom dia',
      })

      expectOk(result)
      expect(mockedGroupRepo.create).not.toHaveBeenCalled()
      expect(mockedGroupMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ groupId: 'g1', senderWaId: '5511988887777' }),
      )
    })

    it('should auto-create the group instead of dropping the message when unknown', async () => {
      mockedGroupMessageRepo.findByProviderMessageId.mockResolvedValue(ok(null))
      mockedGroupRepo.findByGroupJid.mockResolvedValue(ok(null))
      const autoCreated = createFakeWhatsAppGroupWithParticipants({
        id: 'g-new',
        groupJid: '120363000000000000-group',
        name: 'Grupo do Zap',
      })
      mockedGroupRepo.create.mockResolvedValue(ok(autoCreated))
      const created = createFakeWhatsAppGroupMessage({ groupId: 'g-new' })
      mockedGroupMessageRepo.create.mockResolvedValue(ok(created))
      mockedGroupRepo.update.mockResolvedValue(ok(autoCreated))

      const result = await WhatsAppWebhookService.ingestInboundGroupMessage({
        connection,
        groupJid: '120363000000000000-group',
        groupName: 'Grupo do Zap',
        senderWaId: '5511988887777',
        senderName: 'Maria',
        providerMessageId: 'pm-group-2',
        type: 'TEXT',
        text: 'Primeira mensagem de um grupo desconhecido',
      })

      expectOk(result)
      expect(mockedGroupRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          workspaceId: 'ws1',
          connectionId: 'conn1',
          groupJid: '120363000000000000-group',
          name: 'Grupo do Zap',
        }),
      )
      expect(mockedGroupMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ groupId: 'g-new' }),
      )
    })

    it('should dedupe by providerMessageId', async () => {
      mockedGroupMessageRepo.findByProviderMessageId.mockResolvedValue(
        ok(createFakeWhatsAppGroupMessage({ providerMessageId: 'pm-dup' })),
      )

      const result = await WhatsAppWebhookService.ingestInboundGroupMessage({
        connection,
        groupJid: '120363000000000000-group',
        senderWaId: '5511988887777',
        providerMessageId: 'pm-dup',
        type: 'TEXT',
        text: 'Duplicada',
      })

      expectOk(result)
      expect(mockedGroupRepo.findByGroupJid).not.toHaveBeenCalled()
    })
  })
})
