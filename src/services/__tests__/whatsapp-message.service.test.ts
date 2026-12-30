import { describe, expect, it, vi } from 'vitest'
import { createFakeCrmCommunicationBlock } from '@/src/__tests__/factories/crm-communication-block.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { createFakeWhatsAppConnection } from '@/src/__tests__/factories/whatsapp-connection.factory'
import { createFakeWhatsAppContact } from '@/src/__tests__/factories/whatsapp-contact.factory'
import { createFakeWhatsAppConversationWithPreview } from '@/src/__tests__/factories/whatsapp-conversation.factory'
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
vi.mock('@/src/services/whatsapp-sla.service', () => ({
  WhatsAppSlaService: { onOutbound: vi.fn(async () => undefined) },
}))
vi.mock('@/src/services/crm-lead-funnel-trigger', () => ({
  CrmLeadFunnelTrigger: { fire: vi.fn().mockResolvedValue(undefined) },
}))
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/whatsapp-connection.repository')
vi.mock('@/src/repositories/whatsapp-contact.repository')
vi.mock('@/src/repositories/whatsapp-conversation.repository')
vi.mock('@/src/repositories/whatsapp-message.repository')
vi.mock('@/src/lib/whatsapp/realtime', () => ({
  publishWhatsAppEvent: vi.fn(async () => undefined),
}))
vi.mock('@/src/lib/whatsapp/transcription-queue', () => ({
  enqueueTranscription: vi.fn(async () => true),
}))
vi.mock('@/src/services/whatsapp-transcription.service', () => ({
  WhatsAppTranscriptionService: { request: vi.fn() },
}))
vi.mock('@/src/lib/whatsapp/send', () => ({
  WhatsAppSend: {
    text: vi.fn(async () => ({
      ok: true,
      value: { providerMessageId: 'pm1' },
    })),
    media: vi.fn(async () => ({
      ok: true,
      value: { providerMessageId: 'pm2' },
    })),
    template: vi.fn(async () => ({
      ok: true,
      value: { providerMessageId: 'pm3' },
    })),
    contact: vi.fn(async () => ({
      ok: true,
      value: { providerMessageId: 'pm4' },
    })),
    edit: vi.fn(async () => ({ ok: true, value: undefined })),
    reaction: vi.fn(async () => ({ ok: true, value: undefined })),
  },
}))

import { whatsappOutsideBusinessHours } from '@/src/errors'
import { WhatsAppSend } from '@/src/lib/whatsapp/send'
import { enqueueTranscription } from '@/src/lib/whatsapp/transcription-queue'
import { CrmCommunicationBlockRepository } from '@/src/repositories/crm-communication-block.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WhatsAppConnectionRepository } from '@/src/repositories/whatsapp-connection.repository'
import { WhatsAppContactRepository } from '@/src/repositories/whatsapp-contact.repository'
import { WhatsAppConversationRepository } from '@/src/repositories/whatsapp-conversation.repository'
import { WhatsAppMessageRepository } from '@/src/repositories/whatsapp-message.repository'
import { CrmLeadFunnelTrigger } from '@/src/services/crm-lead-funnel-trigger'
import { WhatsAppBusinessHoursService } from '@/src/services/whatsapp-business-hours.service'
import { WhatsAppSlaService } from '@/src/services/whatsapp-sla.service'
import { WhatsAppTranscriptionService } from '@/src/services/whatsapp-transcription.service'
import { WhatsAppMessageService } from '../whatsapp-message.service'

const mockedMembershipRepo = vi.mocked(MembershipRepository)
const mockedConnectionRepo = vi.mocked(WhatsAppConnectionRepository)
const mockedContactRepo = vi.mocked(WhatsAppContactRepository)
const mockedConversationRepo = vi.mocked(WhatsAppConversationRepository)
const mockedMessageRepo = vi.mocked(WhatsAppMessageRepository)
const mockedSend = vi.mocked(WhatsAppSend)

function mockSendableConversation(overrides: { aiActive?: boolean } = {}) {
  mockedMembershipRepo.findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role: 'MEMBER' })),
  )
  const conversation = createFakeWhatsAppConversationWithPreview({
    id: 'conv1',
    workspaceId: 'ws1',
    connectionId: 'conn1',
    aiActive: overrides.aiActive ?? false,
  })
  const connection = createFakeWhatsAppConnection({
    id: 'conn1',
    workspaceId: 'ws1',
  })
  mockedConversationRepo.findById.mockResolvedValue(ok(conversation))
  mockedConnectionRepo.findById.mockResolvedValue(ok(connection))
  return { conversation, connection }
}

describe('WhatsAppMessageService', () => {
  describe('sendText()', () => {
    it('should send the text message and persist it as OUT', async () => {
      mockSendableConversation()
      const created = createFakeWhatsAppMessage({
        direction: 'OUT',
        text: 'Olá!',
      })
      mockedMessageRepo.create.mockResolvedValue(ok(created))
      mockedConversationRepo.update.mockResolvedValue(
        ok(createFakeWhatsAppConversationWithPreview()),
      )

      const result = await WhatsAppMessageService.sendText(
        'u1',
        'ws1',
        'conv1',
        { text: 'Olá!' },
      )

      const dto = expectOk(result)
      expect(dto.direction).toBe('OUT')
      expect(mockedSend.text).toHaveBeenCalled()
      expect(mockedMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          direction: 'OUT',
          type: 'TEXT',
          text: 'Olá!',
          senderUserId: 'u1',
          providerMessageId: 'pm1',
        }),
      )
      // The first human answer closes the SLA first-response clock.
      expect(WhatsAppSlaService.onOutbound).toHaveBeenCalledWith({
        workspaceId: 'ws1',
        conversationId: 'conv1',
        senderUserId: 'u1',
        byAi: false,
      })
    })

    it('should fire SERVICE_STARTED when this message is the first human reply', async () => {
      const { conversation } = mockSendableConversation()
      mockedConversationRepo.findById.mockResolvedValue(
        ok({
          ...conversation,
          firstResponseAt: new Date(Date.now() + 60_000),
        }),
      )
      mockedMessageRepo.create.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ direction: 'OUT', text: 'Olá!' })),
      )
      mockedConversationRepo.update.mockResolvedValue(
        ok(createFakeWhatsAppConversationWithPreview()),
      )

      expectOk(
        await WhatsAppMessageService.sendText('u1', 'ws1', 'conv1', {
          text: 'Olá!',
        }),
      )

      expect(CrmLeadFunnelTrigger.fire).toHaveBeenCalledWith(
        {
          workspaceId: 'ws1',
          personId: conversation.contact.crmPersonId,
          phone: conversation.contact.waId,
        },
        'SERVICE_STARTED',
        'agent_reply',
        'conv1',
      )
    })

    it('should not fire SERVICE_STARTED when the first reply already happened', async () => {
      const { conversation } = mockSendableConversation()
      mockedConversationRepo.findById.mockResolvedValue(
        ok({
          ...conversation,
          firstResponseAt: new Date(Date.now() - 3_600_000),
        }),
      )
      mockedMessageRepo.create.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ direction: 'OUT', text: 'Olá!' })),
      )
      mockedConversationRepo.update.mockResolvedValue(
        ok(createFakeWhatsAppConversationWithPreview()),
      )
      vi.mocked(CrmLeadFunnelTrigger.fire).mockClear()

      expectOk(
        await WhatsAppMessageService.sendText('u1', 'ws1', 'conv1', {
          text: 'Outra',
        }),
      )

      expect(CrmLeadFunnelTrigger.fire).not.toHaveBeenCalled()
    })

    it('should block sending while the AI is handling the conversation', async () => {
      mockSendableConversation({ aiActive: true })

      const result = await WhatsAppMessageService.sendText(
        'u1',
        'ws1',
        'conv1',
        { text: 'Olá!' },
      )

      expectErr(result, 'WHATSAPP_CONVERSATION_AI_HANDLING')
      expect(mockedSend.text).not.toHaveBeenCalled()
      expect(mockedMessageRepo.create).not.toHaveBeenCalled()
    })

    it('should refuse the send to a contact on the communication blocklist', async () => {
      mockSendableConversation()
      mockedConversationRepo.findById.mockResolvedValue(
        ok(
          createFakeWhatsAppConversationWithPreview({
            id: 'conv1',
            workspaceId: 'ws1',
            connectionId: 'conn1',
            aiActive: false,
            contact: createFakeWhatsAppContact({ waId: '5511999990000' }),
          }),
        ),
      )
      vi.mocked(
        CrmCommunicationBlockRepository.findActiveMatches,
      ).mockResolvedValueOnce(
        ok([
          createFakeCrmCommunicationBlock({
            kind: 'PHONE',
            value: '5511999990000',
            reason: 'LEGAL_REQUEST',
          }),
        ]),
      )

      const result = await WhatsAppMessageService.sendText(
        'u1',
        'ws1',
        'conv1',
        { text: 'Olá!' },
      )

      const error = expectErr(result, 'CRM_COMMUNICATION_BLOCKED')
      expect(error.message).toBe('Contato na lista de bloqueio')
      expect(mockedSend.text).not.toHaveBeenCalled()
      expect(mockedMessageRepo.create).not.toHaveBeenCalled()
    })

    it('should lock the agent send outside business hours', async () => {
      mockSendableConversation()
      vi.mocked(WhatsAppBusinessHoursService.assertOpen).mockResolvedValueOnce(
        err(whatsappOutsideBusinessHours()),
      )

      expectErr(
        await WhatsAppMessageService.sendText('u1', 'ws1', 'conv1', {
          text: 'Olá!',
        }),
        'WHATSAPP_OUTSIDE_BUSINESS_HOURS',
      )
      expect(mockedSend.text).not.toHaveBeenCalled()
    })

    it('should not persist a message when the provider send fails', async () => {
      mockSendableConversation()
      mockedSend.text.mockResolvedValueOnce({
        ok: false,
        error: { code: 'WHATSAPP_PROVIDER_ERROR', message: 'timeout' },
      })

      const result = await WhatsAppMessageService.sendText(
        'u1',
        'ws1',
        'conv1',
        { text: 'Olá!' },
      )

      expectErr(result, 'WHATSAPP_PROVIDER_ERROR')
      expect(mockedMessageRepo.create).not.toHaveBeenCalled()
    })
  })

  describe('sendMedia()', () => {
    it('should send media and persist it with the mediaUrl', async () => {
      mockSendableConversation()
      const created = createFakeWhatsAppMessage({
        direction: 'OUT',
        type: 'IMAGE',
        mediaUrl: 'https://minio.internal/whatsapp-media/img.jpg',
      })
      mockedMessageRepo.create.mockResolvedValue(ok(created))
      mockedConversationRepo.update.mockResolvedValue(
        ok(createFakeWhatsAppConversationWithPreview()),
      )

      const result = await WhatsAppMessageService.sendMedia(
        'u1',
        'ws1',
        'conv1',
        {
          mediaUrl: 'https://minio.internal/whatsapp-media/img.jpg',
          type: 'IMAGE',
        },
      )

      const dto = expectOk(result)
      expect(dto.mediaUrl).toBe('https://minio.internal/whatsapp-media/img.jpg')
      expect(mockedSend.media).toHaveBeenCalled()
    })
  })

  describe('audio transcription', () => {
    const audio = createFakeWhatsAppMessage({
      id: 'audio1',
      conversationId: 'conv1',
      type: 'AUDIO',
      mediaUrl: 'https://cdn/ws1/a.ogg',
    })
    const request = vi.mocked(WhatsAppTranscriptionService.request)
    const transcribe = () =>
      WhatsAppMessageService.transcribe('u1', 'ws1', 'conv1', 'audio1')

    it('queues the audio an agent sends', async () => {
      mockSendableConversation()
      mockedMessageRepo.create.mockResolvedValue(ok(audio))
      mockedConversationRepo.update.mockResolvedValue(
        ok(createFakeWhatsAppConversationWithPreview()),
      )
      expectOk(
        await WhatsAppMessageService.sendMedia('u1', 'ws1', 'conv1', {
          mediaUrl: 'https://cdn/ws1/a.ogg',
          type: 'AUDIO',
        }),
      )
      expect(enqueueTranscription).toHaveBeenCalledWith(audio)
    })

    it('transcribes on demand, even while the AI answers the conversation', async () => {
      mockSendableConversation({ aiActive: true })
      mockedMessageRepo.findById.mockResolvedValue(ok(audio))
      request.mockResolvedValue(ok({ id: 'audio1' } as never))
      expectOk(await transcribe())
      expect(request).toHaveBeenCalledWith(audio)
    })

    it('refuses a message of another conversation and a deleted one', async () => {
      request.mockClear()
      mockSendableConversation()
      for (const message of [
        { ...audio, conversationId: 'other' },
        { ...audio, deletedAt: new Date() },
      ]) {
        mockedMessageRepo.findById.mockResolvedValue(ok(message))
        expectErr(await transcribe(), 'WHATSAPP_MESSAGE_NOT_FOUND')
      }
      expect(request).not.toHaveBeenCalled()
    })

    it('refuses who cannot write in the conversation', async () => {
      request.mockClear()
      mockSendableConversation()
      mockedMembershipRepo.findByUserAndWorkspace.mockResolvedValue(
        ok(createFakeMembership({ role: 'VIEWER' })),
      )
      expect((await transcribe()).ok).toBe(false)
      expect(request).not.toHaveBeenCalled()
    })
  })

  describe('sendText() with a reply target', () => {
    it('should resolve the quoted message and pass its providerMessageId', async () => {
      mockSendableConversation()
      mockedMessageRepo.findById.mockResolvedValue(
        ok(
          createFakeWhatsAppMessage({
            id: 'quoted1',
            providerMessageId: 'pm-quoted',
          }),
        ),
      )
      mockedMessageRepo.create.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ replyToMessageId: 'quoted1' })),
      )
      mockedConversationRepo.update.mockResolvedValue(
        ok(createFakeWhatsAppConversationWithPreview()),
      )

      await WhatsAppMessageService.sendText('u1', 'ws1', 'conv1', {
        text: 'Respondendo',
        replyToMessageId: 'quoted1',
      })

      expect(mockedSend.text).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ quotedProviderMessageId: 'pm-quoted' }),
        { cost: expect.objectContaining({ source: 'AGENT' }) },
      )
      expect(mockedMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ replyToMessageId: 'quoted1' }),
      )
    })
  })

  describe('react()', () => {
    it('should send the reaction and persist it on the target message', async () => {
      mockSendableConversation()
      mockedMessageRepo.findById.mockResolvedValue(
        ok(
          createFakeWhatsAppMessage({
            id: 'msg1',
            conversationId: 'conv1',
            providerMessageId: 'pm1',
          }),
        ),
      )
      mockedMessageRepo.update.mockResolvedValue(
        ok(
          createFakeWhatsAppMessage({
            id: 'msg1',
            reactionEmoji: '👍',
            reactedByContact: false,
          }),
        ),
      )

      const result = await WhatsAppMessageService.react(
        'u1',
        'ws1',
        'conv1',
        'msg1',
        { emoji: '👍' },
      )

      const dto = expectOk(result)
      expect(dto.reactionEmoji).toBe('👍')
      expect(mockedSend.reaction).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ providerMessageId: 'pm1', emoji: '👍' }),
      )
      expect(mockedMessageRepo.update).toHaveBeenCalledWith('msg1', {
        reactionEmoji: '👍',
        reactedByContact: false,
      })
    })

    it('should return WHATSAPP_MESSAGE_NOT_FOUND for a message in another conversation', async () => {
      mockSendableConversation()
      mockedMessageRepo.findById.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ id: 'msg1', conversationId: 'other' })),
      )

      const result = await WhatsAppMessageService.react(
        'u1',
        'ws1',
        'conv1',
        'msg1',
        { emoji: '👍' },
      )

      expectErr(result, 'WHATSAPP_MESSAGE_NOT_FOUND')
      expect(mockedSend.reaction).not.toHaveBeenCalled()
    })
  })

  describe('sendContact()', () => {
    it('should send a shared contact card and persist it with the payload', async () => {
      mockSendableConversation()
      mockedContactRepo.findById.mockResolvedValue(
        ok(
          createFakeWhatsAppContact({
            id: 'shared1',
            waId: '5511977776666',
            name: 'João',
          }),
        ),
      )
      const created = createFakeWhatsAppMessage({
        direction: 'OUT',
        type: 'CONTACT',
        contactPayload: { name: 'João', waId: '5511977776666' },
      })
      mockedMessageRepo.create.mockResolvedValue(ok(created))
      mockedConversationRepo.update.mockResolvedValue(
        ok(createFakeWhatsAppConversationWithPreview()),
      )

      const result = await WhatsAppMessageService.sendContact(
        'u1',
        'ws1',
        'conv1',
        { contactId: 'shared1' },
      )

      const dto = expectOk(result)
      expect(dto.type).toBe('CONTACT')
      expect(mockedSend.contact).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          name: 'João',
          waId: '5511977776666',
        }),
        { cost: expect.objectContaining({ source: 'AGENT' }) },
      )
      expect(mockedMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'CONTACT',
          contactPayload: { name: 'João', waId: '5511977776666' },
        }),
      )
    })

    it('should return WHATSAPP_CONTACT_NOT_FOUND for an unknown contact', async () => {
      mockSendableConversation()
      mockedContactRepo.findById.mockResolvedValue(ok(null))

      const result = await WhatsAppMessageService.sendContact(
        'u1',
        'ws1',
        'conv1',
        { contactId: 'unknown' },
      )

      expectErr(result, 'WHATSAPP_CONTACT_NOT_FOUND')
      expect(mockedSend.contact).not.toHaveBeenCalled()
    })
  })

  describe('edit()', () => {
    const MINUTE = 60_000

    function arrange(
      message: Parameters<typeof createFakeWhatsAppMessage>[0] = {},
      provider: 'ZAPI' | 'META' = 'ZAPI',
    ) {
      const { conversation, connection } = mockSendableConversation()
      mockedConnectionRepo.findById.mockResolvedValue(
        ok({ ...connection, provider }),
      )
      const sent = createFakeWhatsAppMessage({
        id: 'msg1',
        conversationId: 'conv1',
        direction: 'OUT',
        status: 'READ',
        text: 'Bom dai',
        providerMessageId: 'pm1',
        ...message,
      })
      mockedMessageRepo.findById.mockResolvedValue(ok(sent))
      mockedMessageRepo.update.mockResolvedValue(
        ok({ ...sent, text: 'Bom dia', editedAt: new Date() }),
      )
      return { conversation }
    }

    const edit = (text = 'Bom dia') =>
      WhatsAppMessageService.edit('u1', 'ws1', 'conv1', 'msg1', { text })

    it('should edit on the provider, then save and publish the new text', async () => {
      const { conversation } = arrange()

      const dto = expectOk(await edit())

      expect(dto).toMatchObject({
        text: 'Bom dia',
        editedAt: expect.any(String),
      })
      expect(mockedSend.edit).toHaveBeenCalledWith(expect.anything(), {
        to: conversation.contact.waId,
        providerMessageId: 'pm1',
        text: 'Bom dia',
      })
      expect(mockedMessageRepo.update).toHaveBeenCalledWith('msg1', {
        text: 'Bom dia',
        editedAt: expect.any(Date),
      })
    })

    it.each([
      ['a received message', { direction: 'IN' as const }],
      ['a media message', { type: 'IMAGE' as const }],
      ['a failed message', { status: 'FAILED' as const }],
      [
        'a message sent more than 15 minutes ago',
        { createdAt: new Date(Date.now() - 16 * MINUTE) },
      ],
    ])(
      'should refuse %s without calling the provider',
      async (_name, message) => {
        arrange(message)

        expectErr(await edit(), 'WHATSAPP_MESSAGE_NOT_EDITABLE')
        expect(mockedSend.edit).not.toHaveBeenCalled()
        expect(mockedMessageRepo.update).not.toHaveBeenCalled()
      },
    )

    it('should refuse on a Meta number', async () => {
      arrange({}, 'META')

      expectErr(await edit(), 'WHATSAPP_MESSAGE_NOT_EDITABLE')
      expect(mockedSend.edit).not.toHaveBeenCalled()
    })

    it.each([
      ['in another conversation', { conversationId: 'other' }],
      ['deleted in Steel', { deletedAt: new Date() }],
    ])('should not find a message %s', async (_name, message) => {
      arrange(message)

      expectErr(await edit(), 'WHATSAPP_MESSAGE_NOT_FOUND')
      expect(mockedSend.edit).not.toHaveBeenCalled()
    })

    it('should send nothing when the text did not change', async () => {
      arrange()

      expectOk(await edit('Bom dai'))
      expect(mockedSend.edit).not.toHaveBeenCalled()
      expect(mockedMessageRepo.update).not.toHaveBeenCalled()
    })

    it('should keep the old text when the provider refuses', async () => {
      arrange()
      mockedSend.edit.mockResolvedValueOnce(
        err(whatsappOutsideBusinessHours('recusado')),
      )

      expectErr(await edit())
      expect(mockedMessageRepo.update).not.toHaveBeenCalled()
    })
  })

  describe('remove()', () => {
    it('should soft-delete a message belonging to the conversation', async () => {
      mockSendableConversation()
      mockedMessageRepo.findById.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ id: 'msg1', conversationId: 'conv1' })),
      )
      mockedMessageRepo.update.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ id: 'msg1' })),
      )

      const result = await WhatsAppMessageService.remove(
        'u1',
        'ws1',
        'conv1',
        'msg1',
      )

      const value = expectOk(result)
      expect(value).toEqual({ id: 'msg1' })
      expect(mockedMessageRepo.update).toHaveBeenCalledWith('msg1', {
        deletedAt: expect.any(Date),
      })
    })

    it('should return WHATSAPP_MESSAGE_NOT_FOUND for a message in another conversation', async () => {
      mockSendableConversation()
      mockedMessageRepo.findById.mockResolvedValue(
        ok(createFakeWhatsAppMessage({ id: 'msg1', conversationId: 'other' })),
      )

      const result = await WhatsAppMessageService.remove(
        'u1',
        'ws1',
        'conv1',
        'msg1',
      )

      expectErr(result, 'WHATSAPP_MESSAGE_NOT_FOUND')
      expect(mockedMessageRepo.update).not.toHaveBeenCalled()
    })
  })

  describe('list()', () => {
    it('should return the conversation history', async () => {
      mockedMembershipRepo.findByUserAndWorkspace.mockResolvedValue(
        ok(createFakeMembership({ role: 'MEMBER' })),
      )
      mockedConversationRepo.findById.mockResolvedValue(
        ok(createFakeWhatsAppConversationWithPreview({ id: 'conv1' })),
      )
      mockedMessageRepo.listByConversation.mockResolvedValue(
        ok([createFakeWhatsAppMessage(), createFakeWhatsAppMessage()]),
      )

      const result = await WhatsAppMessageService.list('u1', 'ws1', 'conv1', {
        limit: 50,
      })

      const dtos = expectOk(result)
      expect(dtos).toHaveLength(2)
    })

    it('should return WHATSAPP_CONVERSATION_NOT_FOUND for an unknown conversation', async () => {
      mockedMembershipRepo.findByUserAndWorkspace.mockResolvedValue(
        ok(createFakeMembership({ role: 'MEMBER' })),
      )
      mockedConversationRepo.findById.mockResolvedValue(ok(null))

      const result = await WhatsAppMessageService.list('u1', 'ws1', 'conv1', {
        limit: 50,
      })

      expectErr(result, 'WHATSAPP_CONVERSATION_NOT_FOUND')
    })
  })
})
