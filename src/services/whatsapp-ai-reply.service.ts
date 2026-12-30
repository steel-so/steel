import type { WhatsAppMessage } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import {
  type AiContentPart,
  type AiMessage,
  type AiToolSpec,
  type AiUsageTokens,
  getOpenAiClient,
} from '@/src/lib/ai'
import { wrapUntrusted } from '@/src/lib/ai/guardrails/injection'
import {
  type AutoReplyLimitHit,
  autoReplyLimitsInstruction,
} from '@/src/lib/ai/guardrails/limits'
import { runToolLoop } from '@/src/lib/ai/tool-loop'
import { transcribeAudio } from '@/src/lib/ai/transcription'
import { ok, type Result } from '@/src/lib/result'
import {
  type AiCampaignActionRequest,
  buildAiCampaignActionTools,
  buildAiCampaignSystemSection,
  parseAiCampaignActionCall,
  selectAiCampaignActionRequests,
} from '@/src/lib/whatsapp/ai-campaign-actions'
import {
  composeWhatsAppAiSystemPrompt,
  promptCitesHandoffMarker,
  WHATSAPP_AI_HANDOFF_MARKER,
} from '@/src/lib/whatsapp/ai-compose'
import {
  replyAnnouncesHandoff,
  replyHandsOffSilently,
} from '@/src/lib/whatsapp/ai-handoff'
import { AI_LOOP_NOTE, detectAiLoop } from '@/src/lib/whatsapp/ai-loop-guard'
import {
  AI_MEDIA_TOOL_NAME,
  type AiMediaItem,
  buildAiMediaSection,
  buildAiMediaTool,
  parseAiMediaCall,
} from '@/src/lib/whatsapp/ai-media'
import {
  loadZapAiTools,
  ZAP_TOOL_ROUNDS,
  ZAP_TOOLS_SYSTEM_SECTION,
} from '@/src/lib/whatsapp/ai-reply-tools'
import { formatInsightsForNotification } from '@/src/lib/whatsapp/conversation-insights'
import { readInboundMedia } from '@/src/lib/whatsapp/media'
import { queueEntry } from '@/src/lib/whatsapp/queue-entry'
import { publishWhatsAppEvent } from '@/src/lib/whatsapp/realtime'
import {
  buildReplyKnowledgeSection,
  customerQueryText,
} from '@/src/lib/whatsapp/reply-knowledge'
import { WhatsAppSend } from '@/src/lib/whatsapp/send'
import { toWhatsAppConversationDTO } from '@/src/mappers/whatsapp-conversation.mapper'
import { toWhatsAppMessageDTO } from '@/src/mappers/whatsapp-message.mapper'
import { WhatsAppAiConfigRepository } from '@/src/repositories/whatsapp-ai-config.repository'
import { WhatsAppAiKnowledgeDocumentRepository } from '@/src/repositories/whatsapp-ai-knowledge-document.repository'
import { WhatsAppAiMediaRepository } from '@/src/repositories/whatsapp-ai-media.repository'
import { WhatsAppBroadcastRepository } from '@/src/repositories/whatsapp-broadcast.repository'
import { WhatsAppContactRepository } from '@/src/repositories/whatsapp-contact.repository'
import { WhatsAppConversationRepository } from '@/src/repositories/whatsapp-conversation.repository'
import { WhatsAppConversationEventRepository } from '@/src/repositories/whatsapp-conversation-event.repository'
import { WhatsAppMessageRepository } from '@/src/repositories/whatsapp-message.repository'
import {
  checkAutoReplyGuardrails,
  reportAutoReplyGuardrailHit,
} from './ai-guardrails.service'
import { AiProcedureRuntime } from './ai-procedure-runtime.service'
import { AiUsageService } from './ai-usage.service'
import { CrmCommunicationBlockService } from './crm-communication-block.service'
import { dispatchSteelAgentEvent } from './steel-agent-dispatcher'
import { WhatsAppAiCampaignService } from './whatsapp-ai-campaign.service'
import { WhatsAppAiCampaignActionService } from './whatsapp-ai-campaign-action.service'
import { WhatsAppBusinessHoursService } from './whatsapp-business-hours.service'
import { WhatsAppConversationLinkService } from './whatsapp-conversation-link.service'
import { whatsAppTeamMemberIds } from './whatsapp-conversation-scope.service'
import { WhatsAppDistributionService } from './whatsapp-distribution.service'
import { WhatsAppInsightsService } from './whatsapp-insights.service'
import {
  notifyWhatsAppUsers,
  whatsAppAdminIds,
  whatsAppConversationPath,
} from './whatsapp-notify'
import { WhatsAppReplyKnowledgeService } from './whatsapp-reply-knowledge.service'
import { WhatsAppSlaService } from './whatsapp-sla.service'

const HISTORY_LIMIT = 100

// Injeção direta no prompt (sem embeddings/busca — decisão registrada no
// plano: poucos documentos por workspace no caso de uso real). Limite de
// caracteres pra não estourar o contexto do modelo com muitos documentos.
const KNOWLEDGE_BASE_CHAR_BUDGET = 20_000

// Convenção de handoff: a IA inclui esse marcador na resposta quando decide
// transferir para um humano; o service remove antes de enviar ao cliente.
// Continua marcador de texto (não tool call) — é o jeito de menor risco de
// handoff decidido pela IA sem reescrever esse fluxo já em produção. A
// consulta de agendamento abaixo, por outro lado, usa tool calling de
// verdade: o dado não cabe no prompt estático (é por contato, não por
// workspace) e precisa ser buscado sob demanda.
export {
  type ComposeWhatsAppAiSystemPromptInput,
  composeWhatsAppAiSystemPrompt,
  promptCitesHandoffMarker,
  WHATSAPP_AI_HANDOFF_MARKER,
} from '@/src/lib/whatsapp/ai-compose'

const HANDOFF_FALLBACK_MESSAGE =
  'Vou te transferir para um de nossos atendentes, só um momento.'

const CHECK_APPOINTMENT_TOOL_NAME = 'consultar_exame_agendado'
const CHECK_APPOINTMENT_TOOL: AiToolSpec = {
  name: CHECK_APPOINTMENT_TOOL_NAME,
  description:
    'Consulta se o cliente atual tem algum exame ou compromisso agendado, incluindo data e hora. Use sempre que o cliente perguntar se tem algo marcado, quando é o próximo exame, ou pedir para confirmar/saber o horário — não invente ou assuma uma data sem chamar essa ferramenta primeiro.',
  parameters: { type: 'object', properties: {}, additionalProperties: false },
}

/**
 * Resultado da resposta automática. `skipped` = não havia o que responder
 * (IA desligada, conversa fechada, cota...), `failed` = tentou e falhou no
 * provedor de IA ou no envio. Nenhum dos dois é erro do job: a conversa
 * simplesmente fica para um atendente humano.
 */
export type WhatsAppAiReplyOutcome =
  | {
      status: 'skipped'
      reason:
        | 'conversation_not_found'
        | 'ai_inactive'
        | 'conversation_closed'
        | 'ai_config_inactive'
        | 'ai_quota_exceeded'
        | 'ai_provider_unavailable'
        | 'ai_prepare_failed'
        | 'empty_completion'
        | 'contact_not_found'
        | 'outside_business_hours'
        | 'campaign_unavailable'
        | 'ai_loop_detected'
        | 'contact_blocked'
    }
  | {
      /** Outside the WhatsApp business hours: answer at `retryAt`. */
      status: 'deferred'
      retryAt: Date
    }
  | {
      status: 'failed'
      reason: 'provider_failed' | 'send_failed'
      detail: string
      provider?: string
      model?: string
    }
  | {
      status: 'sent'
      /** Absent on a silent handoff (ADR 0075): no message was sent. */
      messageId?: string
      handoff: boolean
      /** AI campaign actions run after the reply. */
      actions?: number
      /** The draft hit a guardrail and was replaced by the handoff (ADR 0041). */
      guardrail?: AutoReplyLimitHit['kind']
    }

interface AppointmentToolResult {
  hasAppointment: boolean
  appointmentAt?: string
  description?: string
}

/**
 * The workspace's own documents: whole while they fit the budget, otherwise
 * the parts that match the question. When nothing matches (a greeting, an
 * index not built yet) the beginning of the documents is better than nothing.
 */
async function buildKnowledgeBaseSection(
  workspaceId: string,
  question: string,
): Promise<string> {
  const documents =
    await WhatsAppAiKnowledgeDocumentRepository.listReadyTextsByWorkspace(
      workspaceId,
    )
  if (!documents.ok || documents.value.length === 0) return ''

  const whole = documents.value.map((doc) => ({
    title: doc.filename,
    text: doc.extractedText,
  }))
  const size = whole.reduce((sum, doc) => sum + doc.text.length, 0)
  const matching =
    size > KNOWLEDGE_BASE_CHAR_BUDGET
      ? await WhatsAppReplyKnowledgeService.fromDocuments(workspaceId, question)
      : []

  let remaining = KNOWLEDGE_BASE_CHAR_BUDGET
  const sections: string[] = []
  for (const doc of matching.length > 0 ? matching : whole) {
    if (remaining <= 0) break
    const text = doc.text.slice(0, remaining)
    // Uploaded documents are third-party content (ADR 0041): fenced as data.
    sections.push(
      `### ${doc.title}\n${wrapUntrusted(text, 'knowledge_document')}`,
    )
    remaining -= text.length
  }

  return `\n\nBase de conhecimento (use como referência para responder; não mencione que são "documentos anexados"):\n${sections.join('\n\n')}`
}

/**
 * What the auto-reply knows about `question`: the workspace's own documents,
 * plus the KB articles and published Wiki pages that match it (unified index,
 * public content only).
 */
async function buildReplyKnowledge(
  workspaceId: string,
  question: string,
): Promise<string> {
  const [own, shared] = await Promise.all([
    buildKnowledgeBaseSection(workspaceId, question),
    WhatsAppReplyKnowledgeService.forCustomerReply(workspaceId, question),
  ])
  return own + buildReplyKnowledgeSection(shared, 'customer')
}

/**
 * Auto-reply system prompt without the per-message parts (button
 * instruction, tools) — what the eval runner answers with (ADR 0039).
 */
export async function buildWhatsAppAiReplySystem(
  workspaceId: string,
  systemPrompt: string,
  question: string,
): Promise<string> {
  return composeWhatsAppAiSystemPrompt({
    systemPrompt,
    knowledgeBaseSection: await buildReplyKnowledge(workspaceId, question),
  })
}

async function lookupUpcomingAppointment(
  contactId: string,
): Promise<AppointmentToolResult> {
  const result =
    await WhatsAppBroadcastRepository.findUpcomingAppointmentByContact(
      contactId,
    )
  if (!result.ok || !result.value?.appointmentAt) {
    return { hasAppointment: false }
  }
  return {
    hasAppointment: true,
    appointmentAt: result.value.appointmentAt.toISOString(),
    description: result.value.broadcastList.name,
  }
}

function previewForNonText(type: string): string {
  switch (type) {
    case 'IMAGE':
      return '[imagem]'
    case 'AUDIO':
      return '[áudio]'
    case 'VIDEO':
      return '[vídeo]'
    case 'DOCUMENT':
      return '[documento]'
    default:
      return '[mensagem]'
  }
}

// Transcrição usa a OpenAI independentemente do provedor do chat
// (o Claude não transcreve áudio). Sem chave da OpenAI, cai no placeholder.
async function transcribeMediaUrl(
  workspaceId: string,
  mediaUrl: string,
): Promise<string | null> {
  const client = getOpenAiClient()
  if (!client) return null
  try {
    const buffer = await readInboundMedia(workspaceId, mediaUrl)
    if (!buffer) return null
    const transcription = await transcribeAudio(client, buffer, 'audio.ogg')
    return transcription?.text ?? null
  } catch (error) {
    logger.error('queue.whatsapp_ai_reply.transcription_failed', {
      component: 'WhatsappAiReply',
      message: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/** Customer text is third-party content (ADR 0041): fenced as data. */
function fenceCustomerContent(
  content: string | AiContentPart[],
): string | AiContentPart[] {
  if (typeof content === 'string') {
    return wrapUntrusted(content, 'whatsapp_message')
  }
  return content.map((part) =>
    part.type === 'text'
      ? { ...part, text: wrapUntrusted(part.text, 'whatsapp_message') }
      : part,
  )
}

// Only the message that triggered this reply gets the full (costly) media
// read — older history entries stay as cheap text placeholders. Only
// customer-sent (IN) messages are eligible: past assistant image/audio
// output doesn't need re-reading to stay in context.
async function describeMessageContent(
  message: WhatsAppMessage,
  triggerMessageId: string,
  readMedia: boolean,
): Promise<string | AiContentPart[]> {
  if (message.transcript) return `[áudio transcrito] ${message.transcript}`
  const isTrigger = message.id === triggerMessageId
  if (
    !readMedia ||
    !isTrigger ||
    message.direction !== 'IN' ||
    !message.mediaUrl
  ) {
    return message.text ?? previewForNonText(message.type)
  }

  if (message.type === 'IMAGE') {
    return [
      { type: 'text', text: message.text || 'Imagem enviada pelo cliente' },
      { type: 'image', url: message.mediaUrl },
    ]
  }

  if (message.type === 'AUDIO') {
    const transcribed = await transcribeMediaUrl(
      message.workspaceId,
      message.mediaUrl,
    )
    return transcribed
      ? `[áudio transcrito] ${transcribed}`
      : previewForNonText(message.type)
  }

  return message.text ?? previewForNonText(message.type)
}

function prepareFailureReason(
  code: string,
): 'ai_quota_exceeded' | 'ai_provider_unavailable' | 'ai_prepare_failed' {
  if (code === 'AI_QUOTA_EXCEEDED') return 'ai_quota_exceeded'
  if (code === 'AI_PROVIDER_UNAVAILABLE') return 'ai_provider_unavailable'
  return 'ai_prepare_failed'
}

const UNAVAILABLE_AI_TEXT: Record<
  ReturnType<typeof prepareFailureReason>,
  string
> = {
  ai_quota_exceeded:
    'A cota mensal de IA do workspace acabou. A conversa precisa de um atendente.',
  ai_provider_unavailable:
    'O provedor de IA está indisponível ou sem chave configurada. A conversa precisa de um atendente.',
  ai_prepare_failed:
    'Não foi possível preparar a resposta da IA. A conversa precisa de um atendente.',
}

/**
 * The AI could not answer (quota used up, provider down): a person must
 * take over. Turns the AI off for the conversation (so the next message
 * does not repeat this), leaves a timeline note "IA sem cota, assuma" and
 * tells the admins once a day per reason. Best effort: a failure here is
 * logged and never fails the job.
 */
/** Links the conversation to its lead/campaign and reads the attendance; never throws. */
async function readAttendanceInsights(conversationId: string): Promise<string> {
  try {
    await WhatsAppConversationLinkService.link(conversationId)
    const result = await WhatsAppInsightsService.analyze(conversationId)
    return result.ok && result.value
      ? formatInsightsForNotification(result.value)
      : ''
  } catch {
    return ''
  }
}

async function handOffUnavailableAi(input: {
  workspaceId: string
  conversationId: string
  assigned: boolean
  reason: ReturnType<typeof prepareFailureReason>
}): Promise<void> {
  const { workspaceId, conversationId, reason } = input
  const base = { component: 'WhatsappAiReply', workspaceId, conversationId }
  const text = UNAVAILABLE_AI_TEXT[reason]
  try {
    const updated = await WhatsAppConversationRepository.update(
      conversationId,
      {
        aiActive: false,
        aiHandoff: true,
        status: 'IN_PROGRESS',
        ...(input.assigned ? {} : queueEntry()),
      },
    )
    if (!updated.ok) {
      logger.error('queue.whatsapp_ai_reply.unavailable_handoff_failed', {
        ...base,
        message: updated.error.message,
      })
      return
    }
    const event = await WhatsAppConversationEventRepository.create({
      workspaceId,
      conversationId,
      kind: 'AI_UNAVAILABLE',
      source: 'AI_REPLY',
      actorUserId: null,
      reason: text,
    })
    if (!event.ok) {
      logger.error('queue.whatsapp_ai_reply.unavailable_event_failed', {
        ...base,
        message: event.error.message,
      })
    }
    const day = new Date().toISOString().slice(0, 10)
    await notifyWhatsAppUsers({
      workspaceId,
      kind: 'WHATSAPP_AI_UNAVAILABLE',
      userIds: await whatsAppAdminIds(workspaceId),
      title: 'A IA do WhatsApp parou de responder',
      body: `${text} Confira a cota e o provedor em Ajustes > IA.`,
      path: '/settings/whatsapp',
      dedupeKey: `whatsapp-ai-unavailable:${workspaceId}:${reason}:${day}`,
      meta: { conversationId, reason },
    })
    const fresh = await WhatsAppConversationRepository.findById(
      conversationId,
      workspaceId,
    )
    if (fresh.ok && fresh.value) {
      await publishWhatsAppEvent(workspaceId, {
        type: 'conversation.updated',
        conversation: toWhatsAppConversationDTO(fresh.value),
      })
    }
  } catch (error) {
    logger.error('queue.whatsapp_ai_reply.unavailable_handoff_error', {
      ...base,
      message: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * The contact looks like another bot (our AI would answer it forever): turn
 * the AI off for the conversation, put it in the queue for a person and
 * leave a timeline note. Nothing is sent to the contact. Best effort.
 */
async function handOffAiLoop(input: {
  workspaceId: string
  conversationId: string
  assigned: boolean
  reason: string
  /** Timeline note; defaults to the loop note. */
  note?: string
  /** Audit trigger; defaults to `ai_loop`. */
  trigger?: string
}): Promise<void> {
  const { workspaceId, conversationId } = input
  const base = { component: 'WhatsappAiReply', workspaceId, conversationId }
  try {
    const updated = await WhatsAppConversationRepository.update(
      conversationId,
      {
        aiActive: false,
        aiHandoff: true,
        status: 'IN_PROGRESS',
        ...(input.assigned ? {} : queueEntry()),
      },
    )
    if (!updated.ok) {
      logger.error('queue.whatsapp_ai_reply.loop_handoff_failed', {
        ...base,
        message: updated.error.message,
      })
      return
    }
    const event = await WhatsAppConversationEventRepository.create({
      workspaceId,
      conversationId,
      kind: 'AI_GUARDRAIL_HANDOFF',
      source: 'AI_GUARDRAIL',
      actorUserId: null,
      reason: input.note ?? AI_LOOP_NOTE,
    })
    if (!event.ok) {
      logger.error('queue.whatsapp_ai_reply.loop_event_failed', {
        ...base,
        message: event.error.message,
      })
    }
    auditMutation({
      entity: 'whatsapp_conversation',
      action: 'update',
      actorId: null,
      targetId: conversationId,
      meta: {
        aiHandoff: true,
        trigger: input.trigger ?? 'ai_loop',
        loop: input.reason,
        actor: 'system',
      },
    })
    const fresh = await WhatsAppConversationRepository.findById(
      conversationId,
      workspaceId,
    )
    if (fresh.ok && fresh.value) {
      await publishWhatsAppEvent(workspaceId, {
        type: 'conversation.updated',
        conversation: toWhatsAppConversationDTO(fresh.value),
      })
    }
  } catch (error) {
    logger.error('queue.whatsapp_ai_reply.loop_handoff_error', {
      ...base,
      message: error instanceof Error ? error.message : String(error),
    })
  }
}

const AI_NO_REPLY_NOTE =
  'A IA não conseguiu responder ao cliente. Assuma a conversa.'

/**
 * The AI ran but nothing reached the customer (empty answer, provider or send
 * failure): the conversation goes to a person instead of staying in silence
 * with the AI on. Same effect as the loop handoff, with its own note.
 */
async function handOffNoReply(input: {
  workspaceId: string
  conversationId: string
  assigned: boolean
  reason: 'empty_completion' | 'provider_failed' | 'send_failed'
}): Promise<void> {
  logger.warn('queue.whatsapp_ai_reply.no_reply_handoff', {
    component: 'WhatsappAiReply',
    workspaceId: input.workspaceId,
    conversationId: input.conversationId,
    reason: input.reason,
  })
  await handOffAiLoop({
    ...input,
    note: AI_NO_REPLY_NOTE,
    trigger: `ai_${input.reason}`,
  })
}

/**
 * Sends the library files the AI picked, right after its text, and records
 * each one as an outgoing message of the conversation. A failed file is
 * logged and skipped: the text reply already went out.
 */
async function sendAiMedia(input: {
  workspaceId: string
  conversationId: string
  connection: Parameters<typeof WhatsAppSend.media>[0]
  to: string
  media: {
    mediaUrl: string
    mediaType: 'IMAGE' | 'VIDEO' | 'AUDIO' | 'DOCUMENT'
    key: string
  }[]
}): Promise<void> {
  for (const media of input.media) {
    const type = media.mediaType === 'VIDEO' ? 'video' : 'image'
    const sent = await WhatsAppSend.media(
      input.connection,
      { to: input.to, mediaUrl: media.mediaUrl, type },
      { cost: { source: 'AI_REPLY', conversationId: input.conversationId } },
    )
    if (!sent.ok) {
      logger.warn('queue.whatsapp_ai_reply.media_send_failed', {
        component: 'WhatsappAiReply',
        workspaceId: input.workspaceId,
        conversationId: input.conversationId,
        key: media.key,
        reason: sent.error.code,
      })
      continue
    }
    const saved = await WhatsAppMessageRepository.create({
      workspaceId: input.workspaceId,
      conversationId: input.conversationId,
      direction: 'OUT',
      type: media.mediaType === 'VIDEO' ? 'VIDEO' : 'IMAGE',
      mediaUrl: media.mediaUrl,
      providerMessageId: sent.value.providerMessageId,
      status: 'SENT',
      sentByAi: true,
    })
    if (saved.ok) {
      await publishWhatsAppEvent(input.workspaceId, {
        type: 'message.created',
        conversationId: input.conversationId,
        message: toWhatsAppMessageDTO(saved.value),
      })
    }
  }
}

export const WhatsAppAiReplyService = {
  /**
   * Resposta automática da IA a uma mensagem recebida. Fluxo de sistema
   * (job em background, sem usuário): não checa membership — a conversa já
   * foi aceita pelo webhook —, usa o provedor/modelo padrão do workspace e
   * respeita a cota (`AiUsageService.prepare`). Auditoria com `actorId: null`.
   */
  async generateReply(input: {
    conversationId: string
    messageId: string
    /** Button action `AI_INSTRUCTION`: answer now, following this extra
     * instruction, even when the automatic AI is off for the conversation
     * or the workspace (the click asked for it). */
    instruction?: string
  }): Promise<Result<WhatsAppAiReplyOutcome>> {
    const { conversationId, messageId, instruction } = input

    const found =
      await WhatsAppConversationRepository.findByIdWithConnection(
        conversationId,
      )
    if (!found.ok) return found
    const conversation = found.value
    if (!conversation) {
      return ok({ status: 'skipped', reason: 'conversation_not_found' })
    }
    if (!conversation.aiActive && !instruction) {
      return ok({ status: 'skipped', reason: 'ai_inactive' })
    }
    // Conversa fechada: a IA só volta a responder depois de reaberta.
    if (conversation.status === 'CLOSED') {
      return ok({ status: 'skipped', reason: 'conversation_closed' })
    }
    const workspaceId = conversation.workspaceId

    // Communication blocklist: a blocked number is never auto-answered, but
    // its inbound messages were already stored by the webhook.
    const listedContact = await WhatsAppContactRepository.findById(
      conversation.contactId,
      workspaceId,
    )
    if (listedContact.ok && listedContact.value) {
      const listed = await CrmCommunicationBlockService.isBlocked(workspaceId, {
        phone: listedContact.value.waId,
        channel: 'WHATSAPP',
        legacyOptOut: false,
      })
      if (listed.ok && listed.value) {
        return ok({ status: 'skipped', reason: 'contact_blocked' })
      }
    }

    const aiConfig =
      await WhatsAppAiConfigRepository.findByWorkspace(workspaceId)
    if (!aiConfig.ok) return aiConfig
    // An AI campaign answers its own conversations even with the
    // workspace's automatic AI off (it has its own instructions/actions).
    const campaign = conversation.aiCampaignId
      ? await WhatsAppAiCampaignService.findForReply(conversation.aiCampaignId)
      : null
    if (campaign && !campaign.ok) return campaign
    const campaignContext = campaign?.ok ? campaign.value : null
    // The campaign of this conversation is gone (archived or AI replies
    // off): the generic assistant must not take over a campaign thread with
    // no actions to close or transfer it — a person does.
    if (conversation.aiCampaignId && !campaignContext && !instruction) {
      logger.warn('queue.whatsapp_ai_reply.campaign_unavailable', {
        component: 'WhatsappAiReply',
        workspaceId,
        conversationId,
        campaignId: conversation.aiCampaignId,
      })
      const handedOff = await WhatsAppConversationRepository.update(
        conversationId,
        {
          aiActive: false,
          aiHandoff: true,
          status: 'IN_PROGRESS',
          ...(conversation.assignedUserId ? {} : queueEntry()),
        },
      )
      if (!handedOff.ok) return handedOff
      return ok({ status: 'skipped', reason: 'campaign_unavailable' })
    }
    if (!aiConfig.value?.active && !instruction && !campaignContext) {
      return ok({ status: 'skipped', reason: 'ai_config_inactive' })
    }
    const config = {
      systemPrompt: aiConfig.value?.systemPrompt ?? '',
      readMedia: aiConfig.value?.readMedia ?? false,
    }

    // Business hours lock the AI too: the answer waits for the opening (a
    // window with no weekday never opens — the AI stays quiet).
    if (conversation.connection.module === 'COMMUNICATION') {
      const hours = await WhatsAppBusinessHoursService.check(workspaceId)
      if (!hours.ok) return hours
      if (!hours.value.open) {
        return ok(
          hours.value.nextOpeningAt
            ? { status: 'deferred', retryAt: hours.value.nextOpeningAt }
            : { status: 'skipped', reason: 'outside_business_hours' },
        )
      }
    }

    // Provedor/modelo = padrão do workspace para a resposta automática (job
    // em background, sem usuário). Cota esgotada ou nenhum provedor
    // disponível: não responde — a conversa fica para um atendente humano.
    const prepared = await AiUsageService.prepare(workspaceId, 'WHATSAPP_REPLY')
    if (!prepared.ok) {
      const reason = prepareFailureReason(prepared.error.code)
      await handOffUnavailableAi({
        workspaceId,
        conversationId,
        assigned: Boolean(conversation.assignedUserId),
        reason,
      })
      return ok({ status: 'skipped', reason })
    }
    const call = prepared.value

    const history = await WhatsAppMessageRepository.listLatestByConversation(
      conversationId,
      HISTORY_LIMIT,
    )
    if (!history.ok) return history

    const orderedHistory = history.value.slice().reverse()

    // Another bot on the other side (assistente virtual, auto-responder):
    // never answer it — a person takes over. A button click that asked for
    // an answer (`instruction`) is not a loop.
    if (!instruction) {
      const loop = detectAiLoop(orderedHistory)
      if (loop) {
        logger.warn('queue.whatsapp_ai_reply.loop_detected', {
          component: 'WhatsappAiReply',
          workspaceId,
          conversationId,
          loop,
        })
        await handOffAiLoop({
          workspaceId,
          conversationId,
          assigned: Boolean(conversation.assignedUserId),
          reason: loop,
        })
        return ok({ status: 'skipped', reason: 'ai_loop_detected' })
      }
    }
    const messages: AiMessage[] = await Promise.all(
      orderedHistory.map(async (message): Promise<AiMessage> => {
        const content = await describeMessageContent(
          message,
          messageId,
          config.readMedia,
        )
        // Vision content parts only ever come back for IN messages (see
        // describeMessageContent), so the 'assistant' branch is always a
        // plain string at runtime.
        return message.direction === 'IN'
          ? { role: 'user', content: fenceCustomerContent(content) }
          : { role: 'assistant', content: content as string }
      }),
    )
    const knowledgeBaseSection = await buildReplyKnowledge(
      workspaceId,
      customerQueryText(orderedHistory),
    )
    const zapTools =
      listedContact.ok && listedContact.value
        ? await loadZapAiTools(workspaceId, {
            waId: listedContact.value.waId,
            name: listedContact.value.name,
          })
        : null
    // Images/videos the workspace uploaded for the AI to send (campaign
    // threads included: the rule of each file says when).
    const mediaRows = await WhatsAppAiMediaRepository.listByWorkspace(
      workspaceId,
      { onlyActive: true },
    )
    const mediaLibrary = mediaRows.ok ? mediaRows.value : []
    const mediaItems: AiMediaItem[] = mediaLibrary.map((row) => ({
      key: row.key,
      name: row.name,
      whenToSend: row.whenToSend,
      mediaType: row.mediaType === 'VIDEO' ? 'VIDEO' : 'IMAGE',
    }))
    const mediaToSend: typeof mediaLibrary = []
    // A5: mandatory-step procedures (null = nothing to offer this turn).
    const procedureStart = await AiProcedureRuntime.beginTurn({
      workspaceId,
      subjectType: 'WHATSAPP_CONVERSATION',
      subjectId: conversationId,
      channel: 'WHATSAPP',
      resolveVariables: async (): Promise<Record<string, string>> => {
        const found = await WhatsAppContactRepository.findById(
          conversation.contactId,
          workspaceId,
        )
        return found.ok && found.value
          ? {
              contact_name: found.value.name ?? '',
              contact_phone: found.value.waId,
            }
          : {}
      },
    })
    const procedureTurn = procedureStart.ok ? procedureStart.value : null

    const baseSystem = composeWhatsAppAiSystemPrompt({
      systemPrompt: config.systemPrompt,
      instruction,
      zapToolsSection: zapTools ? ZAP_TOOLS_SYSTEM_SECTION : '',
      mediaSection: buildAiMediaSection(mediaItems),
      limitsSection: call.guardrails
        ? autoReplyLimitsInstruction(call.guardrails.limits)
        : '',
      knowledgeBaseSection,
      campaignSection: campaignContext
        ? buildAiCampaignSystemSection({
            name: campaignContext.campaign.name,
            objective: campaignContext.campaign.objective,
            instructions: campaignContext.campaign.instructions,
            actions: campaignContext.actions,
          })
        : '',
    })
    const systemNow = () => baseSystem + (procedureTurn?.section() ?? '')

    const campaignActions = campaignContext?.actions ?? []
    const baseTools = [
      CHECK_APPOINTMENT_TOOL,
      ...(mediaItems.length > 0 ? [buildAiMediaTool(mediaItems)] : []),
      ...buildAiCampaignActionTools(campaignActions),
      ...(zapTools?.specs ?? []),
    ]
    const toolsNow = () => [...baseTools, ...(procedureTurn?.tools() ?? [])]
    const actionRequests: AiCampaignActionRequest[] = []
    let replyText: string
    const usage: AiUsageTokens = { inputTokens: 0, outputTokens: 0 }
    try {
      const toolRounds = Math.max(
        zapTools ? ZAP_TOOL_ROUNDS : 1,
        procedureTurn ? 3 : 1,
      )
      const { text } = await runToolLoop({
        call,
        messages,
        usage,
        // The extra one can only answer, so tools never keep the customer
        // waiting.
        maxRounds: toolRounds + 1,
        prepare: () => ({ system: systemNow(), tools: toolsNow() }),
        execute: async (toolCall, { forceText }) => {
          if (forceText) return JSON.stringify({ error: 'Responda ao cliente' })
          const procedureContent = procedureTurn?.owns(toolCall.name)
            ? await procedureTurn.handle(toolCall)
            : null
          const actionRequest = procedureContent
            ? null
            : parseAiCampaignActionCall(campaignActions, toolCall)
          if (actionRequest) actionRequests.push(actionRequest)
          let content: string
          if (procedureContent) {
            content = procedureContent
          } else if (toolCall.name === AI_MEDIA_TOOL_NAME) {
            const picked = parseAiMediaCall(mediaItems, toolCall)
            const row = picked
              ? mediaLibrary.find((media) => media.key === picked.key)
              : undefined
            if (row && !mediaToSend.some((media) => media.id === row.id)) {
              mediaToSend.push(row)
            }
            content = JSON.stringify(
              row
                ? {
                    ok: true,
                    mensagem:
                      'O arquivo será enviado junto com a sua resposta. Responda ao cliente agora com uma frase curta.',
                  }
                : { error: 'Arquivo desconhecido' },
            )
          } else if (zapTools?.names.has(toolCall.name)) {
            content = await zapTools.run({
              toolCall,
              conversationId,
              tainted: call.guard?.tainted() ?? false,
            })
          } else {
            const toolResult =
              toolCall.name === CHECK_APPOINTMENT_TOOL_NAME
                ? await lookupUpcomingAppointment(conversation.contactId)
                : actionRequest
                  ? {
                      ok: true,
                      mensagem:
                        'Ação registrada: será executada assim que sua resposta for enviada. Responda ao cliente agora.',
                    }
                  : { error: `Ferramenta desconhecida: ${toolCall.name}` }
            content = JSON.stringify(toolResult)
          }
          return content
        },
      })
      replyText = text.trim()
    } catch (error) {
      await handOffNoReply({
        workspaceId,
        conversationId,
        assigned: Boolean(conversation.assignedUserId),
        reason: 'provider_failed',
      })
      return ok({
        status: 'failed',
        reason: 'provider_failed',
        detail: error instanceof Error ? error.message : String(error),
        provider: call.model.provider,
        model: call.model.model,
      })
    } finally {
      await AiUsageService.record(call, { workspaceId, userId: null, usage })
    }

    const contact = await WhatsAppContactRepository.findById(
      conversation.contactId,
      workspaceId,
    )
    if (!contact.ok) return contact
    if (!contact.value) {
      return ok({ status: 'skipped', reason: 'contact_not_found' })
    }

    const runCampaignActions = async (): Promise<number> => {
      const selected = selectAiCampaignActionRequests(actionRequests)
      if (!campaignContext || selected.length === 0 || !contact.value) return 0
      await WhatsAppAiCampaignActionService.run(
        {
          campaign: campaignContext.campaign,
          conversation,
          contact: contact.value,
        },
        selected,
      )
      return selected.length
    }

    // A5: the engine decides what the customer receives (fixed messages,
    // the model's words for the current step) and whether a human takes over.
    let procedureHandoff = false
    if (procedureTurn) {
      const modelWantsHandoff = replyText.includes(WHATSAPP_AI_HANDOFF_MARKER)
      const finished = await procedureTurn.finish(
        replyText.replaceAll(WHATSAPP_AI_HANDOFF_MARKER, '').trim(),
        { modelRequestedHandoff: modelWantsHandoff },
      )
      replyText = finished.reply
      procedureHandoff = finished.handoff || modelWantsHandoff
    }

    if (!replyText) {
      // The AI may act without writing (e.g. close a finished conversation).
      const actions = await runCampaignActions()
      // Nothing to say, nothing done and no file to send: the customer would
      // be left in silence with the AI still on, so a person takes over.
      if (actions === 0 && mediaToSend.length === 0) {
        await handOffNoReply({
          workspaceId,
          conversationId,
          assigned: Boolean(conversation.assignedUserId),
          reason: 'empty_completion',
        })
      }
      return ok({ status: 'skipped', reason: 'empty_completion' })
    }

    // Last check before the customer sees it (ADR 0041): prompt injection,
    // forbidden topic, or a promise beyond the authority limits → the draft
    // is dropped and a human takes over with the note.
    const inbound = orderedHistory.find((m) => m.id === messageId)?.text ?? ''
    const guardrail = checkAutoReplyGuardrails(call, {
      inbound,
      reply: replyText.replaceAll(WHATSAPP_AI_HANDOFF_MARKER, ''),
    })
    // ADR 0075: a handoff by marker or announced transfer is silent. The
    // model's text (it often narrates "vou transferir...") never reaches the
    // customer; the platform only guarantees the handoff itself.
    const silentHandoff =
      !guardrail && !procedureHandoff && replyHandsOffSilently(replyText)
    const shouldHandoff =
      Boolean(guardrail) ||
      procedureHandoff ||
      silentHandoff ||
      // The model promised something only a person can do and forgot the
      // marker. Skipped when the user's prompt owns the handoff rule.
      (!promptCitesHandoffMarker(config.systemPrompt) &&
        replyAnnouncesHandoff(replyText))
    const textToSend = silentHandoff
      ? null
      : guardrail
        ? HANDOFF_FALLBACK_MESSAGE
        : shouldHandoff
          ? replyText.replaceAll(WHATSAPP_AI_HANDOFF_MARKER, '').trim() ||
            HANDOFF_FALLBACK_MESSAGE
          : replyText

    let message: Awaited<
      ReturnType<typeof WhatsAppMessageRepository.create>
    > | null = null
    if (textToSend !== null) {
      const sendResult = await WhatsAppSend.text(
        conversation.connection,
        {
          to: contact.value.waId,
          text: textToSend,
        },
        { cost: { source: 'AI_REPLY', conversationId } },
      )
      if (!sendResult.ok) {
        // A failed send must not keep a conversation with the AI that
        // decided to hand it off.
        if (!shouldHandoff) {
          await handOffNoReply({
            workspaceId,
            conversationId,
            assigned: Boolean(conversation.assignedUserId),
            reason: 'send_failed',
          })
          return ok({
            status: 'failed',
            reason: 'send_failed',
            detail: sendResult.error.code,
          })
        }
        logger.error('queue.whatsapp_ai_reply.handoff_send_failed', {
          component: 'WhatsappAiReply',
          workspaceId,
          conversationId,
          code: sendResult.error.code,
        })
      } else {
        message = await WhatsAppMessageRepository.create({
          workspaceId,
          conversationId,
          direction: 'OUT',
          type: 'TEXT',
          text: textToSend,
          providerMessageId: sendResult.value.providerMessageId,
          status: 'SENT',
          sentByAi: true,
        })
        if (!message.ok) return message
      }
    }

    const updated = await WhatsAppConversationRepository.update(
      conversationId,
      {
        ...(message ? { lastMessageAt: new Date() } : {}),
        ...(shouldHandoff
          ? {
              aiActive: false,
              aiHandoff: true,
              status: 'IN_PROGRESS' as const,
              ...(conversation.assignedUserId ? {} : queueEntry()),
            }
          : {}),
      },
    )
    if (!updated.ok) return updated

    // Counts as the first response only when the SLA policy says so.
    if (message) {
      await WhatsAppSlaService.onOutbound({
        workspaceId,
        conversationId,
        senderUserId: null,
        byAi: true,
      })
    }

    if (guardrail) {
      reportAutoReplyGuardrailHit({
        workspaceId,
        feature: 'WHATSAPP_REPLY',
        kind: guardrail.kind,
        targetType: 'whatsapp_conversation',
        targetId: conversationId,
      })
      // Timeline note for whoever takes over (never sent to the contact).
      const event = await WhatsAppConversationEventRepository.create({
        workspaceId,
        conversationId,
        kind: 'AI_GUARDRAIL_HANDOFF',
        source: 'AI_GUARDRAIL',
        actorUserId: null,
        reason: guardrail.note,
      })
      if (!event.ok) {
        logger.error('queue.whatsapp_ai_reply.guardrail_event_failed', {
          component: 'WhatsappAiReply',
          workspaceId,
          conversationId,
          message: event.error.message,
        })
      }
    }

    if (shouldHandoff) {
      auditMutation({
        entity: 'whatsapp_conversation',
        action: 'update',
        actorId: null,
        targetId: conversationId,
        meta: {
          aiHandoff: true,
          trigger: guardrail ? 'guardrail' : 'ai',
          ...(guardrail && { guardrail: guardrail.kind }),
          actor: 'system',
        },
      })
      // Read first so the distribution notice carries it too.
      const insights = await readAttendanceInsights(conversationId)
      // The AI handed off: with the automatic distribution on, the next
      // agent takes it (and hears about it from the distribution).
      let distributedTo: string | null = null
      if (!conversation.assignedUserId) {
        const distribution =
          await WhatsAppDistributionService.distributeConversation(
            workspaceId,
            conversationId,
          )
        if (distribution.ok && distribution.value.assigned) {
          distributedTo = distribution.value.userId
        }
      }
      // A human must take over: the assignee, else the conversation's team
      // (Equipes), else the module admins (capped) — never every member
      // with conversation access.
      const label = contact.value.name ?? contact.value.waId
      if (!distributedTo)
        await notifyWhatsAppUsers({
          workspaceId,
          kind: 'WHATSAPP_AI_HANDOFF',
          userIds: conversation.assignedUserId
            ? [conversation.assignedUserId]
            : conversation.teamId
              ? await whatsAppTeamMemberIds(workspaceId, conversation.teamId)
              : await whatsAppAdminIds(workspaceId),
          title: 'A IA transferiu uma conversa para você',
          body: [
            guardrail
              ? `${label} precisa de um atendente. ${guardrail.note}`
              : `${label} precisa de um atendente.`,
            insights,
          ]
            .filter(Boolean)
            .join('\n'),
          path: whatsAppConversationPath(conversationId),
          meta: { conversationId },
        })
      void dispatchSteelAgentEvent(workspaceId, 'zap.ai.handoff', {
        conversationId,
      })
    }

    if (message?.ok) {
      await publishWhatsAppEvent(workspaceId, {
        type: 'message.created',
        conversationId,
        message: toWhatsAppMessageDTO(message.value),
      })
    }

    // Files the AI chose to send (a guardrail hit drops the whole draft; a
    // silent handoff sends nothing).
    if (!guardrail && !silentHandoff) {
      await sendAiMedia({
        workspaceId,
        conversationId,
        connection: conversation.connection,
        to: contact.value.waId,
        media: mediaToSend,
      })
    }

    const fresh = await WhatsAppConversationRepository.findById(
      conversationId,
      workspaceId,
    )
    if (fresh.ok && fresh.value) {
      await publishWhatsAppEvent(workspaceId, {
        type: 'conversation.updated',
        conversation: toWhatsAppConversationDTO(fresh.value),
      })
    }

    // Guardrail hit: the draft was dropped, so are its actions.
    const actions = guardrail ? 0 : await runCampaignActions()

    return ok({
      status: 'sent',
      ...(message?.ok && { messageId: message.value.id }),
      handoff: shouldHandoff,
      ...(actions > 0 && { actions }),
      ...(guardrail && { guardrail: guardrail.kind }),
    })
  },
}
