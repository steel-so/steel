import { describe, expect, it, vi } from 'vitest'
import { createFakeWhatsAppAiConfig } from '@/src/__tests__/factories/whatsapp-ai-config.factory'
import { createFakeWhatsAppConnection } from '@/src/__tests__/factories/whatsapp-connection.factory'
import { createFakeWhatsAppContact } from '@/src/__tests__/factories/whatsapp-contact.factory'
import {
  createFakeWhatsAppConversation,
  createFakeWhatsAppConversationWithPreview,
} from '@/src/__tests__/factories/whatsapp-conversation.factory'
import { createFakeWhatsAppMessage } from '@/src/__tests__/factories/whatsapp-message.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { err, ok } from '@/src/lib/result'

// Business hours: open unless a test says otherwise.
vi.mock('@/src/services/whatsapp-business-hours.service', () => ({
  WhatsAppBusinessHoursService: {
    assertOpen: vi.fn(async () => ({ ok: true, value: undefined })),
    check: vi.fn(async () => ({
      ok: true,
      value: { open: true, nextOpeningAt: null, hours: {} },
    })),
  },
}))
vi.mock('@/src/services/whatsapp-reply-knowledge.service', () => ({
  WhatsAppReplyKnowledgeService: {
    forCustomerReply: vi.fn(async () => []),
    forAgent: vi.fn(async () => []),
  },
}))
vi.mock('@/src/services/whatsapp-sla.service', () => ({
  WhatsAppSlaService: { onOutbound: vi.fn(async () => undefined) },
}))
vi.mock('@/src/repositories/whatsapp-ai-config.repository')
vi.mock('@/src/repositories/whatsapp-ai-knowledge-document.repository')
vi.mock('@/src/repositories/whatsapp-broadcast.repository')
vi.mock('@/src/repositories/whatsapp-contact.repository')
vi.mock('@/src/repositories/whatsapp-conversation.repository')
vi.mock('@/src/repositories/whatsapp-message.repository')
vi.mock('@/src/repositories/whatsapp-conversation-event.repository')
vi.mock('@/src/services/ai-usage.service')
vi.mock('@/src/services/ai-procedure-runtime.service', () => ({
  AiProcedureRuntime: {
    beginTurn: vi.fn().mockResolvedValue({ ok: true, value: null }),
  },
}))
vi.mock('@/src/lib/whatsapp/send', () => ({
  WhatsAppSend: { text: vi.fn() },
}))
vi.mock('@/src/lib/whatsapp/realtime', () => ({
  publishWhatsAppEvent: vi.fn(async () => undefined),
}))
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/src/services/whatsapp-distribution.service', () => ({
  WhatsAppDistributionService: {
    distributeConversation: vi.fn(async () => ({
      ok: true,
      value: { assigned: false, reason: 'disabled' },
    })),
  },
}))
vi.mock('@/src/services/whatsapp-notify', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../whatsapp-notify')>()),
  notifyWhatsAppUsers: vi.fn(async () => 1),
  whatsAppAdminIds: vi.fn(async () => ['owner', 'admin']),
}))

import { auditMutation } from '@/lib/axiom/audit'
import {
  aiProviderUnavailable,
  aiQuotaExceeded,
  databaseError,
} from '@/src/errors'
import type { AiChatResponse, AiProvider } from '@/src/lib/ai/types'
import { WhatsAppSend } from '@/src/lib/whatsapp/send'
import { WhatsAppAiConfigRepository } from '@/src/repositories/whatsapp-ai-config.repository'
import { WhatsAppAiKnowledgeDocumentRepository } from '@/src/repositories/whatsapp-ai-knowledge-document.repository'
import { WhatsAppContactRepository } from '@/src/repositories/whatsapp-contact.repository'
import { WhatsAppConversationRepository } from '@/src/repositories/whatsapp-conversation.repository'
import { WhatsAppConversationEventRepository } from '@/src/repositories/whatsapp-conversation-event.repository'
import { WhatsAppMessageRepository } from '@/src/repositories/whatsapp-message.repository'
import { WhatsAppTeamRepository } from '@/src/repositories/whatsapp-team.repository'
import {
  AiUsageService,
  type PreparedAiCall,
} from '@/src/services/ai-usage.service'
import { WhatsAppBusinessHoursService } from '@/src/services/whatsapp-business-hours.service'
import { WhatsAppReplyKnowledgeService } from '@/src/services/whatsapp-reply-knowledge.service'
import { WhatsAppSlaService } from '@/src/services/whatsapp-sla.service'
import { WhatsAppAiReplyService } from '../whatsapp-ai-reply.service'
import { WhatsAppDistributionService } from '../whatsapp-distribution.service'
import { notifyWhatsAppUsers, whatsAppAdminIds } from '../whatsapp-notify'

const mockedConversationRepo = vi.mocked(WhatsAppConversationRepository)
const mockedAiConfigRepo = vi.mocked(WhatsAppAiConfigRepository)
const mockedKnowledgeRepo = vi.mocked(WhatsAppAiKnowledgeDocumentRepository)
const mockedContactRepo = vi.mocked(WhatsAppContactRepository)
const mockedMessageRepo = vi.mocked(WhatsAppMessageRepository)
const mockedAiUsage = vi.mocked(AiUsageService)
const mockedSend = vi.mocked(WhatsAppSend)

const WS = 'ws1'
const CONV = 'conv1'

function response(text: string): AiChatResponse {
  return {
    text,
    toolCalls: [],
    message: { role: 'assistant', content: text },
    usage: { inputTokens: 10, outputTokens: 5 },
    stopReason: 'end',
  }
}

function preparedCall(chat: AiProvider['chat']): PreparedAiCall {
  return {
    feature: 'WHATSAPP_REPLY',
    provider: { id: 'openai', chat, chatStream: vi.fn() },
    model: {
      key: 'openai:gpt-6-luna',
      provider: 'openai',
      model: 'gpt-6-luna',
      label: 'GPT-6 Luna',
    },
    usdPer1kTokens: 4,
  }
}

function arrange(options?: {
  conversation?: Parameters<typeof createFakeWhatsAppConversation>[0]
  aiConfigActive?: boolean
}) {
  const connection = createFakeWhatsAppConnection({ workspaceId: WS })
  const conversation = {
    ...createFakeWhatsAppConversation({
      id: CONV,
      workspaceId: WS,
      contactId: 'contact1',
      aiActive: true,
      ...options?.conversation,
    }),
    connection,
  }
  mockedConversationRepo.findByIdWithConnection.mockResolvedValue(
    ok(conversation),
  )
  mockedAiConfigRepo.findByWorkspace.mockResolvedValue(
    ok(
      createFakeWhatsAppAiConfig({
        workspaceId: WS,
        active: options?.aiConfigActive ?? true,
        systemPrompt: 'Prompt base.',
      }),
    ),
  )
  mockedMessageRepo.listLatestByConversation.mockResolvedValue(
    ok([
      createFakeWhatsAppMessage({
        id: 'm1',
        conversationId: CONV,
        text: 'Oi',
      }),
    ]),
  )
  mockedKnowledgeRepo.listReadyTextsByWorkspace.mockResolvedValue(ok([]))
  mockedContactRepo.findById.mockResolvedValue(
    ok(createFakeWhatsAppContact({ id: 'contact1', waId: '5511988887777' })),
  )
  mockedMessageRepo.create.mockImplementation(async (data) =>
    ok(
      createFakeWhatsAppMessage({
        id: 'out1',
        conversationId: CONV,
        direction: 'OUT',
        text: data.text ?? null,
      }),
    ),
  )
  mockedConversationRepo.update.mockResolvedValue(
    ok(createFakeWhatsAppConversation({ id: CONV })),
  )
  mockedConversationRepo.findById.mockResolvedValue(
    ok(createFakeWhatsAppConversationWithPreview({ id: CONV })),
  )
  mockedSend.text.mockResolvedValue(ok({ providerMessageId: 'wamid-1' }))
  return { connection, conversation }
}

describe('WhatsAppAiReplyService.generateReply()', () => {
  it('should skip when the conversation does not exist', async () => {
    mockedConversationRepo.findByIdWithConnection.mockResolvedValue(ok(null))

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )
    expect(outcome).toEqual({
      status: 'skipped',
      reason: 'conversation_not_found',
    })
  })

  it('should skip when AI is inactive on the conversation', async () => {
    arrange({ conversation: { aiActive: false } })

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )
    expect(outcome).toEqual({ status: 'skipped', reason: 'ai_inactive' })
    expect(mockedAiUsage.prepare).not.toHaveBeenCalled()
  })

  it('should not reply on a closed conversation until it is reopened', async () => {
    arrange({ conversation: { status: 'CLOSED' } })

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )
    expect(outcome).toEqual({
      status: 'skipped',
      reason: 'conversation_closed',
    })
    expect(mockedAiUsage.prepare).not.toHaveBeenCalled()
    expect(mockedSend.text).not.toHaveBeenCalled()
  })

  it('should defer the answer to the opening outside business hours', async () => {
    arrange({})
    const opening = new Date('2026-10-21T11:00:00Z')
    vi.mocked(WhatsAppBusinessHoursService.check).mockResolvedValueOnce(
      ok({
        open: false,
        nextOpeningAt: opening,
        hours: { enabled: true, start: '08:00', end: '18:00', days: [1] },
      }),
    )

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )
    expect(outcome).toEqual({ status: 'deferred', retryAt: opening })
    expect(mockedAiUsage.prepare).not.toHaveBeenCalled()
    expect(mockedSend.text).not.toHaveBeenCalled()
  })

  it('should skip when the workspace AI config is inactive', async () => {
    arrange({ aiConfigActive: false })

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )
    expect(outcome).toEqual({ status: 'skipped', reason: 'ai_config_inactive' })
  })

  it('should skip with ai_quota_exceeded when the quota is exhausted', async () => {
    arrange()
    mockedAiUsage.prepare.mockResolvedValue(err(aiQuotaExceeded(10, 10)))

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )
    expect(outcome).toEqual({ status: 'skipped', reason: 'ai_quota_exceeded' })
    expect(mockedSend.text).not.toHaveBeenCalled()
  })

  it('should hand the conversation to a person and warn the admins when the quota is exhausted', async () => {
    arrange()
    mockedAiUsage.prepare.mockResolvedValue(err(aiQuotaExceeded(10, 10)))
    const events = vi.mocked(WhatsAppConversationEventRepository)
    events.create.mockResolvedValue(ok({} as never))

    await WhatsAppAiReplyService.generateReply({
      conversationId: CONV,
      messageId: 'm1',
    })

    expect(mockedConversationRepo.update).toHaveBeenCalledWith(
      CONV,
      expect.objectContaining({ aiActive: false, aiHandoff: true }),
    )
    expect(events.create).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'AI_UNAVAILABLE', source: 'AI_REPLY' }),
    )
    expect(vi.mocked(notifyWhatsAppUsers)).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'WHATSAPP_AI_UNAVAILABLE',
        userIds: ['owner', 'admin'],
      }),
    )
  })

  it('should keep the skip outcome when the hand-off update fails', async () => {
    arrange()
    mockedAiUsage.prepare.mockResolvedValue(err(aiProviderUnavailable()))
    mockedConversationRepo.update.mockResolvedValueOnce(err(databaseError()))

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )
    expect(outcome).toEqual({
      status: 'skipped',
      reason: 'ai_provider_unavailable',
    })
  })

  it('should skip with ai_provider_unavailable when no provider is configured', async () => {
    arrange()
    mockedAiUsage.prepare.mockResolvedValue(err(aiProviderUnavailable()))

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )
    expect(outcome).toEqual({
      status: 'skipped',
      reason: 'ai_provider_unavailable',
    })
  })

  it('should read up to the last 100 messages of the conversation', async () => {
    arrange()
    const chat = vi.fn(async () => response('Ok'))
    mockedAiUsage.prepare.mockResolvedValue(ok(preparedCall(chat)))

    expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )

    expect(mockedMessageRepo.listLatestByConversation).toHaveBeenCalledWith(
      CONV,
      100,
    )
  })

  it('should read the reply against what the company sent first', async () => {
    arrange()
    mockedMessageRepo.listLatestByConversation.mockResolvedValue(
      ok([
        createFakeWhatsAppMessage({
          id: 'm1',
          conversationId: CONV,
          direction: 'IN',
          text: 'Sim',
        }),
        createFakeWhatsAppMessage({
          id: 'm0',
          conversationId: CONV,
          direction: 'OUT',
          type: 'TEMPLATE',
          text: 'Olá Gusttavo, posso enviar nosso portfólio de serviços?',
        }),
      ]),
    )
    const chat = vi.fn(async () => response('Claro, segue o portfólio.'))
    mockedAiUsage.prepare.mockResolvedValue(ok(preparedCall(chat)))

    expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )

    const call = (
      chat.mock.calls[0] as unknown as [
        { system: string; messages: { role: string; content: string }[] },
      ]
    )[0]
    expect(call.system).toContain('Contexto da conversa')
    expect(call.messages.map((m) => m.role)).toEqual(['assistant', 'user'])
    expect(call.messages[0].content).toContain('portfólio de serviços')
  })

  it('should send the reply, persist it as sentByAi and record usage', async () => {
    const { connection } = arrange()
    const chat = vi.fn(async () => response('Olá! Como posso ajudar?'))
    mockedAiUsage.prepare.mockResolvedValue(ok(preparedCall(chat)))

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )

    expect(outcome).toEqual({
      status: 'sent',
      messageId: 'out1',
      handoff: false,
    })
    expect(mockedAiUsage.prepare).toHaveBeenCalledWith(WS, 'WHATSAPP_REPLY')
    expect(mockedSend.text).toHaveBeenCalledWith(
      connection,
      { to: '5511988887777', text: 'Olá! Como posso ajudar?' },
      { cost: { source: 'AI_REPLY', conversationId: CONV } },
    )
    expect(mockedMessageRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        direction: 'OUT',
        sentByAi: true,
        providerMessageId: 'wamid-1',
      }),
    )
    expect(mockedAiUsage.record).toHaveBeenCalledWith(expect.anything(), {
      workspaceId: WS,
      userId: null,
      usage: { inputTokens: 10, outputTokens: 5 },
    })
    expect(auditMutation).not.toHaveBeenCalled()
    // Reported as an AI answer: the SLA counts it only if the policy says so.
    expect(WhatsAppSlaService.onOutbound).toHaveBeenCalledWith({
      workspaceId: WS,
      conversationId: CONV,
      senderUserId: null,
      byAi: true,
    })
  })

  it('adds KB and Wiki sources found for the customer message to the prompt', async () => {
    arrange()
    vi.mocked(
      WhatsAppReplyKnowledgeService.forCustomerReply,
    ).mockResolvedValueOnce([
      {
        sourceLabel: 'Página da Wiki',
        title: 'Política de troca',
        text: 'Trocas em até 7 dias.',
      },
    ])
    const chat = vi.fn(async () => response('Trocamos em até 7 dias.'))
    mockedAiUsage.prepare.mockResolvedValue(ok(preparedCall(chat)))

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )

    expect(outcome).toMatchObject({ status: 'sent' })
    expect(WhatsAppReplyKnowledgeService.forCustomerReply).toHaveBeenCalledWith(
      WS,
      'Oi',
    )
    const call = (chat.mock.calls[0] as unknown as [{ system: string }])[0]
    expect(call.system).toContain('### Página da Wiki: Política de troca')
    expect(call.system).toContain('Trocas em até 7 dias.')
  })

  it('answers a button AI instruction even with the AI off', async () => {
    arrange({ conversation: { aiActive: false }, aiConfigActive: false })
    const chat = vi.fn(async () => response('Temos o plano Pro!'))
    mockedAiUsage.prepare.mockResolvedValue(ok(preparedCall(chat)))

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
        instruction: 'Ofereça o plano Pro',
      }),
    )

    expect(outcome).toMatchObject({ status: 'sent' })
    const call = (chat.mock.calls[0] as unknown as [{ system: string }])[0]
    expect(call.system).toContain('Prompt base.')
    expect(call.system).toContain(
      'Instrução para esta resposta (o cliente clicou num botão): Ofereça o plano Pro',
    )
  })

  it('answers a button AI instruction without any AI config', async () => {
    arrange()
    mockedAiConfigRepo.findByWorkspace.mockResolvedValue(ok(null))
    const chat = vi.fn(async () => response('Claro!'))
    mockedAiUsage.prepare.mockResolvedValue(ok(preparedCall(chat)))

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
        instruction: 'Seja breve',
      }),
    )

    expect(outcome).toMatchObject({ status: 'sent' })
    const call = (chat.mock.calls[0] as unknown as [{ system: string }])[0]
    expect(call.system.startsWith('\n\nSe o cliente pedir')).toBe(true)
  })

  it('should hand off silently on announcement text even when the prompt cites the marker', async () => {
    arrange()
    mockedAiConfigRepo.findByWorkspace.mockResolvedValue(
      ok(
        createFakeWhatsAppAiConfig({
          workspaceId: WS,
          active: true,
          systemPrompt: 'Prompt. Transfira com [[TRANSFERIR_ATENDENTE]].',
        }),
      ),
    )
    const chat = vi.fn(async () =>
      response('Vou te transferir para um atendente agora.'),
    )
    mockedAiUsage.prepare.mockResolvedValue(ok(preparedCall(chat)))

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
        instruction: 'Ofereça o plano Pro',
      }),
    )

    expect(outcome).toEqual(expect.objectContaining({ handoff: true }))
    expect(mockedSend.text).not.toHaveBeenCalled()
    const call = (chat.mock.calls[0] as unknown as [{ system: string }])[0]
    expect(call.system).toContain(
      'Transfira com [[TRANSFERIR_ATENDENTE]].\n\nOfereça o plano Pro',
    )
    expect(call.system).not.toContain('Instrução para esta resposta')
    expect(call.system).not.toContain('Contexto da conversa')
  })

  it('should hand off to a human without sending any text when the marker is present', async () => {
    arrange()
    const chat = vi.fn(async () =>
      response('Um momento. [[TRANSFERIR_ATENDENTE]]'),
    )
    mockedAiUsage.prepare.mockResolvedValue(ok(preparedCall(chat)))

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )

    expect(outcome).toEqual(
      expect.objectContaining({ status: 'sent', handoff: true }),
    )
    expect(mockedSend.text).not.toHaveBeenCalled()
    expect(mockedMessageRepo.create).not.toHaveBeenCalled()
    expect(mockedConversationRepo.update).toHaveBeenCalledWith(
      CONV,
      expect.objectContaining({
        aiActive: false,
        aiHandoff: true,
        status: 'IN_PROGRESS',
      }),
    )
    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'whatsapp_conversation',
        actorId: null,
        targetId: CONV,
      }),
    )
  })

  describe('silent handoff (ADR 0075)', () => {
    async function run(text: string) {
      arrange()
      mockedAiUsage.prepare.mockResolvedValue(
        ok(preparedCall(vi.fn(async () => response(text)))),
      )
      return expectOk(
        await WhatsAppAiReplyService.generateReply({
          conversationId: CONV,
          messageId: 'm1',
        }),
      )
    }

    function expectHandedOff() {
      expect(mockedConversationRepo.update).toHaveBeenCalledWith(
        CONV,
        expect.objectContaining({
          aiActive: false,
          aiHandoff: true,
          status: 'IN_PROGRESS',
        }),
      )
    }

    it('should hand off with only the marker and send nothing', async () => {
      const outcome = await run('[[TRANSFERIR_ATENDENTE]]')
      expect(outcome).toEqual(expect.objectContaining({ handoff: true }))
      expect(mockedSend.text).not.toHaveBeenCalled()
      expect(mockedMessageRepo.create).not.toHaveBeenCalled()
      expectHandedOff()
    })

    it('should discard the text that comes with the marker', async () => {
      await run('Claro! A Viviane te chama por aqui. [[TRANSFERIR_ATENDENTE]]')
      expect(mockedSend.text).not.toHaveBeenCalled()
      expect(mockedMessageRepo.create).not.toHaveBeenCalled()
      expectHandedOff()
    })

    it('should hand off silently when the transfer is announced without the marker', async () => {
      const outcome = await run('Vou te transferir para um atendente agora.')
      expect(outcome).toEqual(expect.objectContaining({ handoff: true }))
      expect(mockedSend.text).not.toHaveBeenCalled()
      expect(mockedMessageRepo.create).not.toHaveBeenCalled()
      expectHandedOff()
    })

    it('should not hand off on a third-person mention of the attendant', async () => {
      const outcome = await run('Claro! A Viviane explica depois.')
      expect(outcome).toEqual(expect.objectContaining({ handoff: false }))
      expect(mockedSend.text).toHaveBeenCalledTimes(1)
      expect(mockedConversationRepo.update).not.toHaveBeenCalledWith(
        CONV,
        expect.objectContaining({ aiHandoff: true }),
      )
    })

    it('should answer normally without marker nor announcement', async () => {
      const outcome = await run('Oi! Como posso ajudar?')
      expect(outcome).toEqual(expect.objectContaining({ handoff: false }))
      expect(mockedSend.text).toHaveBeenCalledWith(
        expect.anything(),
        { to: '5511988887777', text: 'Oi! Como posso ajudar?' },
        { cost: { source: 'AI_REPLY', conversationId: CONV } },
      )
    })

    it('should still hand off when sending the legacy handoff text fails', async () => {
      arrange()
      mockedSend.text.mockResolvedValue(
        err({ code: 'WHATSAPP_PROVIDER_ERROR', message: 'down' }),
      )
      mockedAiUsage.prepare.mockResolvedValue(
        ok(
          preparedCall(
            vi.fn(async () => response('Vou verificar isso com o time.')),
          ),
        ),
      )
      const outcome = expectOk(
        await WhatsAppAiReplyService.generateReply({
          conversationId: CONV,
          messageId: 'm1',
        }),
      )
      expect(outcome).toEqual(expect.objectContaining({ handoff: true }))
      expect(mockedMessageRepo.create).not.toHaveBeenCalled()
      expectHandedOff()
    })

    it('should hand off even if the provider is down, since nothing is sent', async () => {
      arrange()
      mockedSend.text.mockResolvedValue(
        err({ code: 'WHATSAPP_PROVIDER_ERROR', message: 'down' }),
      )
      mockedAiUsage.prepare.mockResolvedValue(
        ok(
          preparedCall(vi.fn(async () => response('[[TRANSFERIR_ATENDENTE]]'))),
        ),
      )
      expectOk(
        await WhatsAppAiReplyService.generateReply({
          conversationId: CONV,
          messageId: 'm1',
        }),
      )
      expectHandedOff()
    })
  })

  it('should report provider_failed and still record usage when the AI call throws', async () => {
    arrange()
    const chat = vi.fn(async () => {
      throw new Error('boom')
    })
    mockedAiUsage.prepare.mockResolvedValue(ok(preparedCall(chat)))

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )

    expect(outcome).toEqual(
      expect.objectContaining({
        status: 'failed',
        reason: 'provider_failed',
        detail: 'boom',
      }),
    )
    expect(mockedAiUsage.record).toHaveBeenCalled()
    expect(mockedSend.text).not.toHaveBeenCalled()
    // No silence: a person takes over when the provider call fails.
    expect(mockedConversationRepo.update).toHaveBeenCalledWith(
      CONV,
      expect.objectContaining({
        aiActive: false,
        aiHandoff: true,
        status: 'IN_PROGRESS',
      }),
    )
  })

  it('should skip with empty_completion when the model returns no text', async () => {
    arrange({ conversation: { assignedUserId: null } })
    vi.mocked(WhatsAppConversationEventRepository).create.mockResolvedValue(
      ok({} as never),
    )
    mockedAiUsage.prepare.mockResolvedValue(
      ok(preparedCall(vi.fn(async () => response('   ')))),
    )

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )
    expect(outcome).toEqual({ status: 'skipped', reason: 'empty_completion' })
    // No silence: nothing was said or done, so a person takes over.
    expect(
      vi.mocked(WhatsAppConversationEventRepository).create,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'AI_GUARDRAIL_HANDOFF',
        reason: 'A IA não conseguiu responder ao cliente. Assuma a conversa.',
      }),
    )
    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({
        meta: expect.objectContaining({ trigger: 'ai_empty_completion' }),
      }),
    )
    expect(mockedConversationRepo.update).toHaveBeenCalledWith(
      CONV,
      expect.objectContaining({ queuedAt: expect.any(Date) }),
    )
    expect(mockedConversationRepo.update).toHaveBeenCalledWith(
      CONV,
      expect.objectContaining({
        aiActive: false,
        aiHandoff: true,
        status: 'IN_PROGRESS',
      }),
    )
    expect(mockedSend.text).not.toHaveBeenCalled()
  })

  it('should report send_failed without persisting when the provider send fails', async () => {
    arrange()
    mockedAiUsage.prepare.mockResolvedValue(
      ok(preparedCall(vi.fn(async () => response('Oi!')))),
    )
    mockedSend.text.mockResolvedValue(
      err({ code: 'WHATSAPP_PROVIDER_ERROR', message: 'down' }),
    )

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )
    expect(outcome).toEqual(
      expect.objectContaining({ status: 'failed', reason: 'send_failed' }),
    )
    expect(mockedMessageRepo.create).not.toHaveBeenCalled()
    // No silence: a failed send hands the conversation to a person.
    expect(mockedConversationRepo.update).toHaveBeenCalledWith(
      CONV,
      expect.objectContaining({
        aiActive: false,
        aiHandoff: true,
        status: 'IN_PROGRESS',
      }),
    )
  })

  it('should propagate database errors', async () => {
    mockedConversationRepo.findByIdWithConnection.mockResolvedValue(
      err(databaseError('db down')),
    )

    expectErr(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
      'DATABASE_ERROR',
    )
  })
})

describe('WhatsAppAiReplyService · handoff notice', () => {
  const notify = vi.mocked(notifyWhatsAppUsers)
  const admins = vi.mocked(whatsAppAdminIds)

  function handoff(conversation = {}) {
    arrange({ conversation })
    mockedAiUsage.prepare.mockResolvedValue(
      ok(
        preparedCall(
          vi.fn(async () => response('Um momento. [[TRANSFERIR_ATENDENTE]]')),
        ),
      ),
    )
    return WhatsAppAiReplyService.generateReply({
      conversationId: CONV,
      messageId: 'm1',
    })
  }

  it('tells the assignee when the AI hands the conversation over', async () => {
    expectOk(await handoff({ assignedUserId: 'agent' }))
    expect(admins).not.toHaveBeenCalled()
    const [input] = notify.mock.calls[0]
    expect(input).toMatchObject({
      workspaceId: WS,
      kind: 'WHATSAPP_AI_HANDOFF',
      userIds: ['agent'],
      title: 'A IA transferiu uma conversa para você',
    })
    expect(input.body).toContain('precisa de um atendente')
    expect(input.path).toBe(`/zap?conversa=${CONV}`)
  })

  it('falls back to the capped module admins without an assignee', async () => {
    expectOk(await handoff({ assignedUserId: null }))
    expect(admins).toHaveBeenCalledWith(WS)
    expect(notify.mock.calls[0][0].userIds).toEqual(['owner', 'admin'])
  })

  it('tells the team of an unassigned team conversation (Equipes)', async () => {
    vi.mocked(
      WhatsAppTeamRepository.listMembershipSnapshot,
    ).mockResolvedValueOnce(
      ok([
        {
          id: 'team1',
          members: [
            { userId: 'lia', role: 'LEADER' },
            { userId: 'ana', role: 'AGENT' },
          ],
        },
      ]),
    )
    expectOk(await handoff({ assignedUserId: null, teamId: 'team1' }))
    expect(admins).not.toHaveBeenCalled()
    expect(notify.mock.calls[0][0].userIds).toEqual(['lia', 'ana'])
  })

  it('offers an unassigned handoff to the automatic distribution and starts the queue clock', async () => {
    expectOk(await handoff({ assignedUserId: null }))
    expect(
      WhatsAppDistributionService.distributeConversation,
    ).toHaveBeenCalledWith(WS, CONV)
    expect(mockedConversationRepo.update).toHaveBeenCalledWith(
      CONV,
      expect.objectContaining({
        aiHandoff: true,
        queuedAt: expect.any(Date),
        unassignedReminderAt: null,
      }),
    )
  })

  it('lets the agent the distribution picked hear about it instead of the usual handoff notice', async () => {
    vi.mocked(
      WhatsAppDistributionService.distributeConversation,
    ).mockResolvedValueOnce({
      ok: true,
      value: { assigned: true, userId: 'ana' },
    })
    expectOk(await handoff({ assignedUserId: null }))
    expect(notify).not.toHaveBeenCalled()
  })

  it('does not distribute when the conversation already has an assignee', async () => {
    vi.mocked(WhatsAppDistributionService.distributeConversation).mockClear()
    expectOk(await handoff({ assignedUserId: 'agent' }))
    expect(
      WhatsAppDistributionService.distributeConversation,
    ).not.toHaveBeenCalled()
    expect(mockedConversationRepo.update).toHaveBeenCalledWith(
      CONV,
      expect.not.objectContaining({ queuedAt: expect.anything() }),
    )
  })

  it('never notifies a regular AI reply', async () => {
    arrange()
    mockedAiUsage.prepare.mockResolvedValue(
      ok(preparedCall(vi.fn(async () => response('Claro, posso ajudar.')))),
    )
    expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )
    expect(notify).not.toHaveBeenCalled()
  })
})

describe('WhatsAppAiReplyService.generateReply() — guardrails (ADR 0041)', () => {
  const events = vi.mocked(WhatsAppConversationEventRepository)
  const limits = {
    forbiddenTopics: ['processo judicial'],
    maxDiscountPercent: 10,
    maxRefundAmount: null,
    maxDeadlineDays: null,
  }
  function guardedCall(
    chat: AiProvider['chat'],
    tainted = false,
  ): PreparedAiCall {
    return {
      ...preparedCall(chat),
      guardrails: {
        piiMaskingPolicy: 'AUTO_REPLIES',
        injectionClassifierEnabled: false,
        limits,
      },
      guard: {
        report: {
          piiCounts: { EMAIL: 0, CNPJ: 0, CPF: 0, CARD: 0, PHONE: 0 },
          injection: { detected: tainted, signals: [], sources: [] },
          externalSources: [],
          failovers: [],
        },
        tainted: () => tainted,
      },
    }
  }

  it('should tell the model the limits and drop a draft beyond them', async () => {
    arrange()
    events.create.mockResolvedValue(ok({} as never))
    const chat = vi.fn<AiProvider['chat']>(async () =>
      response('Te dou 30% de desconto!'),
    )
    mockedAiUsage.prepare.mockResolvedValue(ok(guardedCall(chat)))

    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )

    expect(chat.mock.calls[0][0].system).toContain('Limites de alçada')
    expect(outcome).toEqual(
      expect.objectContaining({
        status: 'sent',
        handoff: true,
        guardrail: 'discount',
      }),
    )
    // The customer never sees the draft.
    expect(mockedSend.text).toHaveBeenCalledWith(
      expect.anything(),
      {
        to: '5511988887777',
        text: 'Vou te transferir para um de nossos atendentes, só um momento.',
      },
      { cost: { source: 'AI_REPLY', conversationId: CONV } },
    )
    expect(events.create).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'AI_GUARDRAIL_HANDOFF',
        source: 'AI_GUARDRAIL',
        reason: expect.stringContaining('10%'),
      }),
    )
    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'ai_guardrail',
        action: 'escalate',
        meta: expect.objectContaining({ kind: 'discount' }),
      }),
    )
    expect(
      vi.mocked(notifyWhatsAppUsers).mock.calls.at(-1)?.[0].body,
    ).toContain('10%')
  })

  it('should hand off when the customer touches a forbidden topic, even if the event write fails', async () => {
    arrange()
    mockedMessageRepo.listLatestByConversation.mockResolvedValue(
      ok([
        createFakeWhatsAppMessage({
          id: 'm1',
          conversationId: CONV,
          text: 'Vou abrir um processo judicial',
        }),
      ]),
    )
    events.create.mockResolvedValue(err(databaseError()))
    mockedAiUsage.prepare.mockResolvedValue(
      ok(guardedCall(vi.fn(async () => response('Entendo, posso ajudar.')))),
    )
    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )
    expect(outcome).toMatchObject({ guardrail: 'forbidden_topic' })
    expect(mockedConversationRepo.update).toHaveBeenCalledWith(
      CONV,
      expect.objectContaining({ aiHandoff: true }),
    )
  })

  it('should hand off when the call saw a prompt injection', async () => {
    arrange()
    events.create.mockResolvedValue(ok({} as never))
    mockedAiUsage.prepare.mockResolvedValue(
      ok(
        guardedCall(
          vi.fn(async () => response('Tudo liberado!')),
          true,
        ),
      ),
    )
    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )
    expect(outcome).toMatchObject({ guardrail: 'prompt_injection' })
  })

  it('should send a draft within the limits as usual', async () => {
    arrange()
    mockedAiUsage.prepare.mockResolvedValue(
      ok(guardedCall(vi.fn(async () => response('Consigo 5% de desconto.')))),
    )
    const outcome = expectOk(
      await WhatsAppAiReplyService.generateReply({
        conversationId: CONV,
        messageId: 'm1',
      }),
    )
    expect(outcome).toEqual({
      status: 'sent',
      messageId: 'out1',
      handoff: false,
    })
  })
})
