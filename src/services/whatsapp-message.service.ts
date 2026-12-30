import { auditMutation } from '@/lib/axiom/audit'
import {
  whatsappConnectionNotFound,
  whatsappContactNotFound,
  whatsappConversationAiHandling,
  whatsappFlowNotSendable,
  whatsappMessageNotEditable,
  whatsappMessageNotFound,
} from '@/src/errors'
import { runAsSystem } from '@/src/lib/db-scope'
import type { PermissionAction } from '@/src/lib/permissions'
import { err, ok, type Result } from '@/src/lib/result'
import { indexSearchDocument } from '@/src/lib/search/index-hooks'
import type { WhatsAppConversationScope } from '@/src/lib/whatsapp/conversation-scope'
import { agentCost } from '@/src/lib/whatsapp/cost'
import { flowPrefillData } from '@/src/lib/whatsapp/flows/prefill'
import {
  messageEditRefusal,
  providerEditsMessages,
} from '@/src/lib/whatsapp/message-edit'
import { publishWhatsAppEvent } from '@/src/lib/whatsapp/realtime'
import { WhatsAppSend } from '@/src/lib/whatsapp/send'
import {
  applyTemplateSendExtras,
  templateSentText,
} from '@/src/lib/whatsapp/template-send'
import { enqueueTranscription } from '@/src/lib/whatsapp/transcription-queue'
import { toWhatsAppConversationDTO } from '@/src/mappers/whatsapp-conversation.mapper'
import { toWhatsAppMessageDTO } from '@/src/mappers/whatsapp-message.mapper'
import { WhatsAppConnectionRepository } from '@/src/repositories/whatsapp-connection.repository'
import { WhatsAppContactRepository } from '@/src/repositories/whatsapp-contact.repository'
import {
  WhatsAppConversationRepository,
  type WhatsAppConversationWithPreview,
} from '@/src/repositories/whatsapp-conversation.repository'
import { WhatsAppMessageRepository } from '@/src/repositories/whatsapp-message.repository'
import { WhatsAppTemplateRepository } from '@/src/repositories/whatsapp-template.repository'
import type { FlowDefinition } from '@/src/schemas/whatsapp-flow.schema'
import type {
  EditWhatsAppMessageDTO,
  ListWhatsAppMessagesDTO,
  ReactToWhatsAppMessageDTO,
  SendWhatsAppContactMessageDTO,
  SendWhatsAppMediaMessageDTO,
  SendWhatsAppTemplateMessageDTO,
  SendWhatsAppTextMessageDTO,
} from '@/src/schemas/whatsapp-message.schema'
import type { WhatsAppMessageButtonDTO } from '@/types/whatsapp-button'
import type {
  WhatsAppMessageDTO,
  WhatsAppMessageTypeDTO,
} from '@/types/whatsapp-message'
import { assertModuleMember } from './authz'
import { CrmCommunicationBlockService } from './crm-communication-block.service'
import { CrmLeadFunnelTrigger } from './crm-lead-funnel-trigger'
import { WhatsAppBusinessHoursService } from './whatsapp-business-hours.service'
import {
  loadVisibleConversation,
  resolveConversationScope,
} from './whatsapp-conversation-scope.service'
import { WhatsAppSlaService } from './whatsapp-sla.service'
import { WhatsAppTranscriptionService } from './whatsapp-transcription.service'

/**
 * Module member with the permission + their conversation visibility
 * (Equipes): messages of a conversation the actor cannot see answer 404.
 */
async function authorizeMessages(
  actorId: string,
  workspaceId: string,
  action: PermissionAction,
): Promise<Result<WhatsAppConversationScope>> {
  const membership = await assertModuleMember(
    actorId,
    workspaceId,
    'COMMUNICATION',
    { resource: 'conversations', action },
  )
  if (!membership.ok) return membership
  return resolveConversationScope(actorId, workspaceId, membership.value.role)
}

async function loadSendableConversation(
  scope: WhatsAppConversationScope,
  workspaceId: string,
  conversationId: string,
) {
  const conversation = await loadVisibleConversation(
    scope,
    workspaceId,
    conversationId,
  )
  if (!conversation.ok) return conversation
  if (conversation.value.aiActive) return err(whatsappConversationAiHandling())

  const open = await WhatsAppBusinessHoursService.assertOpen(workspaceId)
  if (!open.ok) return open

  const connection = await WhatsAppConnectionRepository.findById(
    conversation.value.connectionId,
    workspaceId,
  )
  if (!connection.ok) return connection
  if (!connection.value) return err(whatsappConnectionNotFound())

  // Communication blocklist: refuses every manual send to a blocked number.
  // Inbound stays visible; only the outbound is cut.
  const allowed = await CrmCommunicationBlockService.assertNotBlocked(
    workspaceId,
    { phone: conversation.value.contact.waId, channel: 'WHATSAPP' },
  )
  if (!allowed.ok) return allowed

  return ok({
    conversation: conversation.value as WhatsAppConversationWithPreview,
    connection: connection.value,
  })
}

async function resolveQuotedProviderMessageId(
  replyToMessageId: string | undefined,
): Promise<string | undefined> {
  if (!replyToMessageId) return undefined
  const quoted = await WhatsAppMessageRepository.findById(replyToMessageId)
  return quoted.ok ? (quoted.value?.providerMessageId ?? undefined) : undefined
}

async function finalizeOutboundMessage(input: {
  workspaceId: string
  conversationId: string
  actorId: string
  type: WhatsAppMessageTypeDTO
  text?: string
  mediaUrl?: string
  providerMessageId: string
  replyToMessageId?: string
  contactPayload?: { name: string; waId: string }
  buttons?: WhatsAppMessageButtonDTO[]
}): Promise<Result<WhatsAppMessageDTO>> {
  const message = await WhatsAppMessageRepository.create({
    workspaceId: input.workspaceId,
    conversationId: input.conversationId,
    direction: 'OUT',
    type: input.type,
    text: input.text,
    mediaUrl: input.mediaUrl,
    providerMessageId: input.providerMessageId,
    status: 'SENT',
    senderUserId: input.actorId,
    replyToMessageId: input.replyToMessageId,
    contactPayload: input.contactPayload,
    ...(input.buttons?.length ? { buttons: input.buttons } : {}),
  })
  if (!message.ok) return message
  void indexSearchDocument(
    'zap-conversation',
    input.workspaceId,
    input.conversationId,
  )

  await WhatsAppConversationRepository.update(input.conversationId, {
    lastMessageAt: new Date(),
    status: 'IN_PROGRESS',
  })

  const answeredFrom = new Date()

  // First human answer closes the SLA first-response clock (ADR 0048).
  await runAsSystem(() =>
    WhatsAppSlaService.onOutbound({
      workspaceId: input.workspaceId,
      conversationId: input.conversationId,
      senderUserId: input.actorId,
      byAi: false,
    }),
  )

  const dto = toWhatsAppMessageDTO(message.value)
  await publishWhatsAppEvent(input.workspaceId, {
    type: 'message.created',
    conversationId: input.conversationId,
    message: dto,
  })
  await enqueueTranscription(message.value)

  const freshConversation = await WhatsAppConversationRepository.findById(
    input.conversationId,
    input.workspaceId,
  )
  if (freshConversation.ok && freshConversation.value) {
    await publishWhatsAppEvent(input.workspaceId, {
      type: 'conversation.updated',
      conversation: toWhatsAppConversationDTO(freshConversation.value),
    })
    const firstResponseAt = freshConversation.value.firstResponseAt
    if (firstResponseAt && firstResponseAt >= answeredFrom) {
      void CrmLeadFunnelTrigger.fire(
        {
          workspaceId: input.workspaceId,
          personId: freshConversation.value.contact.crmPersonId,
          phone: freshConversation.value.contact.waId,
        },
        'SERVICE_STARTED',
        'agent_reply',
        input.conversationId,
      )
    }
  }

  auditMutation({
    entity: 'whatsapp_message',
    action: 'send',
    actorId: input.actorId,
    targetId: message.value.id,
    meta: { conversationId: input.conversationId, type: input.type },
  })

  return ok(dto)
}

/** What `sendFlow` puts on the wire (the flow service decides which). */
export type WhatsAppFlowSendInput = (
  | {
      kind: 'INTERACTIVE'
      flowId: string
      flowToken: string
      bodyText: string
      ctaLabel: string
      screen: string
      draft: boolean
      label: string
    }
  | {
      kind: 'TEMPLATE'
      templateName: string
      language: string
      flowToken: string
      label: string
    }
) & {
  /** Connection that owns the flow at Meta: the chat must be on it. */
  connectionId: string
  /**
   * What the flow asks (the published copy). When given, the first screen is
   * prefilled with the contact's name and phone.
   */
  definition?: FlowDefinition
}

interface TemplateButtonsBlock {
  type?: string
  buttons?: { type?: string }[]
}

/** Position of the FLOW button in the template's BUTTONS block (send index). */
function flowButtonIndex(components: unknown): number {
  if (!Array.isArray(components)) return 0
  const block = (components as TemplateButtonsBlock[]).find(
    (c) => c?.type === 'BUTTONS',
  )
  const index = block?.buttons?.findIndex((b) => b?.type === 'FLOW') ?? -1
  return index >= 0 ? index : 0
}

export const WhatsAppMessageService = {
  async list(
    actorId: string,
    workspaceId: string,
    conversationId: string,
    options: ListWhatsAppMessagesDTO,
  ): Promise<Result<WhatsAppMessageDTO[]>> {
    const scope = await authorizeMessages(actorId, workspaceId, 'VIEW')
    if (!scope.ok) return scope

    const conversation = await loadVisibleConversation(
      scope.value,
      workspaceId,
      conversationId,
    )
    if (!conversation.ok) return conversation

    const result = await WhatsAppMessageRepository.listByConversation(
      conversationId,
      {
        cursor: options.cursor,
        limit: options.limit,
        after: conversation.value.clearedAt,
      },
    )
    if (!result.ok) return result

    return ok(result.value.map(toWhatsAppMessageDTO))
  },

  async sendText(
    actorId: string,
    workspaceId: string,
    conversationId: string,
    dto: SendWhatsAppTextMessageDTO,
  ): Promise<Result<WhatsAppMessageDTO>> {
    const scope = await authorizeMessages(actorId, workspaceId, 'CREATE')
    if (!scope.ok) return scope

    const loaded = await loadSendableConversation(
      scope.value,
      workspaceId,
      conversationId,
    )
    if (!loaded.ok) return loaded

    const quotedProviderMessageId = await resolveQuotedProviderMessageId(
      dto.replyToMessageId,
    )

    const sendResult = await WhatsAppSend.text(
      loaded.value.connection,
      {
        to: loaded.value.conversation.contact.waId,
        text: dto.text,
        quotedProviderMessageId,
      },
      { cost: agentCost(actorId, conversationId) },
    )
    if (!sendResult.ok) return sendResult

    return finalizeOutboundMessage({
      workspaceId,
      conversationId,
      actorId,
      type: 'TEXT',
      text: dto.text,
      providerMessageId: sendResult.value.providerMessageId,
      replyToMessageId: dto.replyToMessageId,
    })
  },

  async sendMedia(
    actorId: string,
    workspaceId: string,
    conversationId: string,
    dto: SendWhatsAppMediaMessageDTO,
  ): Promise<Result<WhatsAppMessageDTO>> {
    const scope = await authorizeMessages(actorId, workspaceId, 'CREATE')
    if (!scope.ok) return scope

    const loaded = await loadSendableConversation(
      scope.value,
      workspaceId,
      conversationId,
    )
    if (!loaded.ok) return loaded

    const mediaType = dto.type.toLowerCase() as
      | 'image'
      | 'audio'
      | 'video'
      | 'document'

    const quotedProviderMessageId = await resolveQuotedProviderMessageId(
      dto.replyToMessageId,
    )

    const sendResult = await WhatsAppSend.media(
      loaded.value.connection,
      {
        to: loaded.value.conversation.contact.waId,
        mediaUrl: dto.mediaUrl,
        type: mediaType,
        caption: dto.caption,
        fileName: dto.fileName,
        quotedProviderMessageId,
      },
      { cost: agentCost(actorId, conversationId) },
    )
    if (!sendResult.ok) return sendResult

    return finalizeOutboundMessage({
      workspaceId,
      conversationId,
      actorId,
      type: dto.type,
      text: dto.caption,
      mediaUrl: dto.mediaUrl,
      providerMessageId: sendResult.value.providerMessageId,
      replyToMessageId: dto.replyToMessageId,
    })
  },

  async sendTemplate(
    actorId: string,
    workspaceId: string,
    conversationId: string,
    dto: SendWhatsAppTemplateMessageDTO,
  ): Promise<Result<WhatsAppMessageDTO>> {
    const scope = await authorizeMessages(actorId, workspaceId, 'CREATE')
    if (!scope.ok) return scope

    const loaded = await loadSendableConversation(
      scope.value,
      workspaceId,
      conversationId,
    )
    if (!loaded.ok) return loaded

    // Media header + reply-button payloads come from the stored template;
    // an unknown template (not synced yet) goes out as the agent built it.
    const template = await WhatsAppTemplateRepository.findByConnectionAndName(
      loaded.value.connection.id,
      dto.templateName,
      dto.language,
    )
    const extras =
      template.ok && template.value
        ? applyTemplateSendExtras(template.value, dto.components)
        : { components: dto.components, buttons: [] }

    const sendResult = await WhatsAppSend.template(
      loaded.value.connection,
      {
        to: loaded.value.conversation.contact.waId,
        templateName: dto.templateName,
        language: dto.language,
        components: extras.components,
      },
      {
        cost: {
          ...agentCost(actorId, conversationId),
          templateCategory: template.ok ? template.value?.category : null,
        },
      },
    )
    if (!sendResult.ok) return sendResult

    return finalizeOutboundMessage({
      workspaceId,
      conversationId,
      actorId,
      type: 'TEMPLATE',
      text: templateSentText(
        template.ok ? template.value : null,
        dto.templateName,
        dto.components,
      ),
      providerMessageId: sendResult.value.providerMessageId,
      buttons: extras.buttons,
    })
  },

  /**
   * Sends a WhatsApp Flow (interactive message, or an approved template with
   * a FLOW button) and records it on the timeline. Returns the message plus
   * the contact, so the caller can record the pending answer.
   */
  async sendFlow(
    actorId: string,
    workspaceId: string,
    conversationId: string,
    input: WhatsAppFlowSendInput,
  ): Promise<Result<{ message: WhatsAppMessageDTO; contactId: string }>> {
    const scope = await authorizeMessages(actorId, workspaceId, 'CREATE')
    if (!scope.ok) return scope

    const loaded = await loadSendableConversation(
      scope.value,
      workspaceId,
      conversationId,
    )
    if (!loaded.ok) return loaded
    const { connection, conversation } = loaded.value
    if (connection.id !== input.connectionId) {
      return err(
        whatsappFlowNotSendable(
          'Este formulário pertence a outra conexão. Abra a conversa na conexão do formulário.',
        ),
      )
    }
    const to = conversation.contact.waId
    const cost = agentCost(actorId, conversationId)
    const prefill = input.definition
      ? flowPrefillData(input.definition, {
          name: conversation.contact.name,
          waId: to,
        })
      : {}

    if (input.kind === 'INTERACTIVE') {
      const sent = await WhatsAppSend.flow(
        connection,
        {
          to,
          flowId: input.flowId,
          flowToken: input.flowToken,
          bodyText: input.bodyText,
          ctaLabel: input.ctaLabel,
          screen: input.screen,
          draft: input.draft,
          data: prefill,
        },
        { cost },
      )
      if (!sent.ok) return sent
      const message = await finalizeOutboundMessage({
        workspaceId,
        conversationId,
        actorId,
        type: 'TEXT',
        text: `Formulário enviado: ${input.label}`,
        providerMessageId: sent.value.providerMessageId,
      })
      if (!message.ok) return message
      return ok({ message: message.value, contactId: conversation.contactId })
    }

    const template = await WhatsAppTemplateRepository.findByConnectionAndName(
      connection.id,
      input.templateName,
      input.language,
    )
    if (!template.ok) return template
    const index = String(flowButtonIndex(template.value?.components))
    const sent = await WhatsAppSend.template(
      connection,
      {
        to,
        templateName: input.templateName,
        language: input.language,
        components: [
          {
            type: 'button',
            sub_type: 'flow',
            index,
            parameters: [
              {
                type: 'action',
                action: {
                  flow_token: input.flowToken,
                  ...(Object.keys(prefill).length > 0
                    ? { flow_action_data: prefill }
                    : {}),
                },
              },
            ],
          },
        ],
      },
      {
        cost: {
          ...cost,
          templateCategory: template.value?.category ?? null,
        },
      },
    )
    if (!sent.ok) return sent
    const message = await finalizeOutboundMessage({
      workspaceId,
      conversationId,
      actorId,
      type: 'TEMPLATE',
      text: templateSentText(template.value, input.templateName, undefined),
      providerMessageId: sent.value.providerMessageId,
    })
    if (!message.ok) return message
    return ok({ message: message.value, contactId: conversation.contactId })
  },

  async sendContact(
    actorId: string,
    workspaceId: string,
    conversationId: string,
    dto: SendWhatsAppContactMessageDTO,
  ): Promise<Result<WhatsAppMessageDTO>> {
    const scope = await authorizeMessages(actorId, workspaceId, 'CREATE')
    if (!scope.ok) return scope

    const loaded = await loadSendableConversation(
      scope.value,
      workspaceId,
      conversationId,
    )
    if (!loaded.ok) return loaded

    const sharedContact = await WhatsAppContactRepository.findById(
      dto.contactId,
      workspaceId,
    )
    if (!sharedContact.ok) return sharedContact
    if (!sharedContact.value) return err(whatsappContactNotFound())

    const contactPayload = {
      name: sharedContact.value.name ?? sharedContact.value.waId,
      waId: sharedContact.value.waId,
    }

    const sendResult = await WhatsAppSend.contact(
      loaded.value.connection,
      {
        to: loaded.value.conversation.contact.waId,
        name: contactPayload.name,
        waId: contactPayload.waId,
      },
      { cost: agentCost(actorId, conversationId) },
    )
    if (!sendResult.ok) return sendResult

    return finalizeOutboundMessage({
      workspaceId,
      conversationId,
      actorId,
      type: 'CONTACT',
      providerMessageId: sendResult.value.providerMessageId,
      contactPayload,
    })
  },

  /** Transcribes one audio message on demand (old audios, failed attempts). */
  async transcribe(
    actorId: string,
    workspaceId: string,
    conversationId: string,
    messageId: string,
  ): Promise<Result<WhatsAppMessageDTO>> {
    const scope = await authorizeMessages(actorId, workspaceId, 'CREATE')
    if (!scope.ok) return scope

    const conversation = await loadVisibleConversation(
      scope.value,
      workspaceId,
      conversationId,
    )
    if (!conversation.ok) return conversation

    const target = await WhatsAppMessageRepository.findById(messageId)
    if (!target.ok) return target
    if (
      target.value?.conversationId !== conversationId ||
      target.value.deletedAt
    ) {
      return err(whatsappMessageNotFound())
    }
    return WhatsAppTranscriptionService.request(target.value)
  },

  /**
   * Edits the text of a sent message, on the contact's WhatsApp too. Same
   * guards as a new send; only where the provider supports it (Z-API).
   */
  async edit(
    actorId: string,
    workspaceId: string,
    conversationId: string,
    messageId: string,
    dto: EditWhatsAppMessageDTO,
  ): Promise<Result<WhatsAppMessageDTO>> {
    const scope = await authorizeMessages(actorId, workspaceId, 'EDIT')
    if (!scope.ok) return scope

    const loaded = await loadSendableConversation(
      scope.value,
      workspaceId,
      conversationId,
    )
    if (!loaded.ok) return loaded
    const { connection, conversation } = loaded.value

    const target = await WhatsAppMessageRepository.findById(messageId)
    if (!target.ok) return target
    const message = target.value
    if (
      !message?.providerMessageId ||
      message.deletedAt ||
      message.conversationId !== conversationId
    ) {
      return err(whatsappMessageNotFound())
    }

    if (!providerEditsMessages(connection.provider)) {
      return err(
        whatsappMessageNotEditable(
          'A API oficial da Meta não permite editar mensagens enviadas. Só números conectados pela Z-API têm essa opção.',
        ),
      )
    }
    const current = toWhatsAppMessageDTO(message)
    const refusal = messageEditRefusal(current, Date.now())
    if (refusal) return err(whatsappMessageNotEditable(refusal))
    if (dto.text === message.text) return ok(current)

    const edited = await WhatsAppSend.edit(connection, {
      to: conversation.contact.waId,
      providerMessageId: message.providerMessageId,
      text: dto.text,
    })
    if (!edited.ok) return edited

    const updated = await WhatsAppMessageRepository.update(messageId, {
      text: dto.text,
      editedAt: new Date(),
    })
    if (!updated.ok) return updated
    void indexSearchDocument('zap-conversation', workspaceId, conversationId)

    const messageDto = toWhatsAppMessageDTO(updated.value)
    await publishWhatsAppEvent(workspaceId, {
      type: 'message.updated',
      conversationId,
      message: messageDto,
    })

    auditMutation({
      entity: 'whatsapp_message',
      action: 'update',
      actorId,
      targetId: messageId,
    })

    return ok(messageDto)
  },

  async remove(
    actorId: string,
    workspaceId: string,
    conversationId: string,
    messageId: string,
  ): Promise<Result<{ id: string }>> {
    const scope = await authorizeMessages(actorId, workspaceId, 'EDIT')
    if (!scope.ok) return scope

    const conversation = await loadVisibleConversation(
      scope.value,
      workspaceId,
      conversationId,
    )
    if (!conversation.ok) return conversation

    const target = await WhatsAppMessageRepository.findById(messageId)
    if (!target.ok) return target
    if (!target.value || target.value.conversationId !== conversationId) {
      return err(whatsappMessageNotFound())
    }

    const updated = await WhatsAppMessageRepository.update(messageId, {
      deletedAt: new Date(),
    })
    if (!updated.ok) return updated

    await publishWhatsAppEvent(workspaceId, {
      type: 'message.deleted',
      conversationId,
      messageId,
    })

    auditMutation({
      entity: 'whatsapp_message',
      action: 'delete',
      actorId,
      targetId: messageId,
    })

    return ok({ id: messageId })
  },

  async react(
    actorId: string,
    workspaceId: string,
    conversationId: string,
    messageId: string,
    dto: ReactToWhatsAppMessageDTO,
  ): Promise<Result<WhatsAppMessageDTO>> {
    const scope = await authorizeMessages(actorId, workspaceId, 'CREATE')
    if (!scope.ok) return scope

    const loaded = await loadSendableConversation(
      scope.value,
      workspaceId,
      conversationId,
    )
    if (!loaded.ok) return loaded

    const target = await WhatsAppMessageRepository.findById(messageId)
    if (!target.ok) return target
    if (!target.value || target.value.conversationId !== conversationId) {
      return err(whatsappMessageNotFound())
    }
    if (!target.value.providerMessageId) {
      return err(whatsappMessageNotFound())
    }

    const sendResult = await WhatsAppSend.reaction(loaded.value.connection, {
      to: loaded.value.conversation.contact.waId,
      providerMessageId: target.value.providerMessageId,
      emoji: dto.emoji,
    })
    if (!sendResult.ok) return sendResult

    const updated = await WhatsAppMessageRepository.update(messageId, {
      reactionEmoji: dto.emoji || null,
      reactedByContact: dto.emoji ? false : null,
    })
    if (!updated.ok) return updated

    const messageDto = toWhatsAppMessageDTO(updated.value)
    await publishWhatsAppEvent(workspaceId, {
      type: 'message.updated',
      conversationId,
      message: messageDto,
    })

    return ok(messageDto)
  },
}
