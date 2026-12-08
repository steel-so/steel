import type {
  DocumentDeliveryChannel,
  DocumentRecipient,
  WhatsAppConnection,
} from '@prisma/client'
import { logger } from '@/lib/axiom/logger'
import { leadPhoneToWaId } from '@/src/lib/crm-cadence/merge'
import { BLOCKED_MESSAGE } from '@/src/lib/crm-communication-block/normalize'
import { sendDocumentSharedEmail } from '@/src/lib/mail/documents/send-document-emails'
import { crossEngineWindowOpen } from '@/src/lib/whatsapp/cross-engine-send'
import { WhatsAppSend } from '@/src/lib/whatsapp/send'
import { documentLinkUrl } from '@/src/mappers/document.mapper'
import { CrossEngineWhatsappRepository } from '@/src/repositories/cross-engine-whatsapp.repository'
import { DocumentLookupRepository } from '@/src/repositories/document-lookup.repository'
import { DocumentRecipientRepository } from '@/src/repositories/document-recipient.repository'
import { WhatsAppContactRepository } from '@/src/repositories/whatsapp-contact.repository'
import type { DocumentDeliveryDTO } from '@/types/document'
import { CrmCommunicationBlockService } from './crm-communication-block.service'
import {
  ensureConversation,
  recordOutboundMessage,
} from './whatsapp-automation-send.service'
import {
  checkWhatsAppOptOut,
  WHATSAPP_OPT_OUT_UNVERIFIED_MESSAGE,
  WHATSAPP_OPTED_OUT_MESSAGE,
} from './whatsapp-opt-out'

/**
 * Delivery of a document to its recipients (ADR 0063): e-mail with the
 * personal link, WhatsApp text through a connected number of the workspace
 * (falls back to LINK and says so) or just the link to copy. Never fails the
 * send: every problem becomes a `delivered: false` with a pt-BR note.
 */

export interface DocumentDeliveryContext {
  workspaceId: string
  documentId: string
  documentTitle: string
  workspaceName: string
  senderName: string
  senderEmail: string | null
  validUntil: Date | null
  message?: string | null
}

export interface DocumentDeliveryOutcome {
  recipient: DocumentRecipient
  delivery: DocumentDeliveryDTO
}

const NO_CONNECTION =
  'Nenhum número de WhatsApp conectado na Comunicação: copie o link e envie você mesmo.'
const BAD_PHONE =
  'O telefone não serve para WhatsApp: copie o link e envie você mesmo.'
const WHATSAPP_FAILED =
  'O WhatsApp não entregou a mensagem: copie o link e envie você mesmo.'
const WINDOW_CLOSED =
  'Fora da janela de 24h do WhatsApp: o contato não escreveu nas últimas 24 horas e a Meta só aceita template. Copie o link ou envie por e-mail.'
const EMAIL_FAILED =
  'Não foi possível enviar o e-mail agora: copie o link e envie por outro canal.'

/** Only the sender's optional message and the personal link, nothing else. */
function whatsappText(
  ctx: DocumentDeliveryContext,
  recipient: DocumentRecipient,
): string {
  const lines: string[] = []
  if (ctx.message) lines.push(ctx.message)
  lines.push(documentLinkUrl(recipient.token))
  return lines.join('\n\n')
}

/**
 * E-mail goes to whoever has an address and WhatsApp to whoever has a phone,
 * both when both exist. `LINK` recipients (and legacy rows) get the link only.
 */
function wantsEmail(recipient: DocumentRecipient): boolean {
  if (recipient.channel === 'LINK') return false
  return recipient.channel === 'EMAIL' || Boolean(recipient.email)
}

function wantsWhatsApp(recipient: DocumentRecipient): boolean {
  if (recipient.channel === 'LINK') return false
  return recipient.channel === 'WHATSAPP' || Boolean(recipient.phone)
}

type Attempt = {
  channel: DocumentDeliveryChannel
  delivered: boolean
  message: string | null
}

async function sendEmail(
  ctx: DocumentDeliveryContext,
  recipient: DocumentRecipient,
): Promise<Attempt> {
  if (!recipient.email) {
    return { channel: 'LINK', delivered: false, message: EMAIL_FAILED }
  }
  const blocked = await CrmCommunicationBlockService.isBlocked(
    ctx.workspaceId,
    { email: recipient.email, channel: 'EMAIL', legacyOptOut: false },
  )
  if (blocked.ok && blocked.value) {
    return { channel: 'LINK', delivered: false, message: BLOCKED_MESSAGE }
  }
  try {
    await sendDocumentSharedEmail({
      to: recipient.email,
      replyTo: ctx.senderEmail,
      recipientName: recipient.name,
      senderName: ctx.senderName,
      workspaceName: ctx.workspaceName,
      documentTitle: ctx.documentTitle,
      documentUrl: documentLinkUrl(recipient.token),
      message: ctx.message ?? null,
    })
    return { channel: 'EMAIL', delivered: true, message: null }
  } catch (error) {
    logger.warn('documents.delivery.email_failed', {
      documentId: ctx.documentId,
      recipientId: recipient.id,
      message: error instanceof Error ? error.message : String(error),
    })
    return { channel: 'EMAIL', delivered: false, message: EMAIL_FAILED }
  }
}

async function sendWhatsApp(
  ctx: DocumentDeliveryContext,
  recipient: DocumentRecipient,
  connection: WhatsAppConnection | null,
): Promise<Attempt> {
  if (!connection) {
    return { channel: 'LINK', delivered: false, message: NO_CONNECTION }
  }
  const waId = recipient.phone ? leadPhoneToWaId(recipient.phone) : null
  if (!waId) return { channel: 'LINK', delivered: false, message: BAD_PHONE }
  if (connection.provider === 'META') {
    const last = await CrossEngineWhatsappRepository.lastInboundAt(
      ctx.workspaceId,
      connection.id,
      waId,
    )
    // A failed lookup counts as closed: never attempt a send Meta may refuse.
    if (!last.ok || !crossEngineWindowOpen(last.value, new Date())) {
      logger.info('documents.delivery.whatsapp_skipped', {
        documentId: ctx.documentId,
        recipientId: recipient.id,
        reason: 'window_closed',
      })
      return { channel: 'LINK', delivered: false, message: WINDOW_CLOSED }
    }
  }
  const optOut = await checkWhatsAppOptOut(ctx.workspaceId, waId)
  if (optOut !== 'allowed') {
    logger.info('documents.delivery.whatsapp_skipped', {
      documentId: ctx.documentId,
      recipientId: recipient.id,
      reason: optOut,
    })
    return {
      channel: 'LINK',
      delivered: false,
      message:
        optOut === 'opted_out'
          ? WHATSAPP_OPTED_OUT_MESSAGE
          : WHATSAPP_OPT_OUT_UNVERIFIED_MESSAGE,
    }
  }
  const text = whatsappText(ctx, recipient)
  const sent = await WhatsAppSend.text(
    connection,
    { to: waId, text },
    { cost: { source: 'OTHER' } },
  )
  if (!sent.ok) {
    logger.warn('documents.delivery.whatsapp_failed', {
      documentId: ctx.documentId,
      recipientId: recipient.id,
      code: sent.error.code,
    })
    return { channel: 'LINK', delivered: false, message: WHATSAPP_FAILED }
  }
  await fileInConversation(ctx, recipient, connection, waId, text, {
    providerMessageId: sent.value.providerMessageId,
  })
  return { channel: 'WHATSAPP', delivered: true, message: null }
}

/**
 * Files the sent message in the contact's Comunicação conversation, so the
 * team sees it there. The customer already got it: a failure here is only
 * logged, never turned into a failed delivery.
 */
async function fileInConversation(
  ctx: DocumentDeliveryContext,
  recipient: DocumentRecipient,
  connection: WhatsAppConnection,
  waId: string,
  text: string,
  sent: { providerMessageId: string },
): Promise<void> {
  try {
    const contact = await WhatsAppContactRepository.upsertByWaId({
      workspaceId: ctx.workspaceId,
      waId,
      name: recipient.name,
    })
    if (!contact.ok) throw new Error(contact.error.code)
    const conversationId = await ensureConversation(
      ctx.workspaceId,
      connection,
      contact.value,
    )
    if (!conversationId.ok) throw new Error(conversationId.error.code)
    const recorded = await recordOutboundMessage({
      workspaceId: ctx.workspaceId,
      conversationId: conversationId.value,
      type: 'TEXT',
      text,
      providerMessageId: sent.providerMessageId,
    })
    if (!recorded.ok) throw new Error(recorded.error.code)
  } catch (error) {
    logger.warn('documents.delivery.record_failed', {
      documentId: ctx.documentId,
      recipientId: recipient.id,
      message: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * One recipient, one summary: the first channel that worked (else the first
 * attempt), `delivered` when any worked, and the notes of the ones that did
 * not. `attempts` keeps each channel's own result.
 */
function summarize(
  recipient: DocumentRecipient,
  attempts: Array<Attempt & { via: 'EMAIL' | 'WHATSAPP' | 'LINK' }>,
): DocumentDeliveryDTO {
  const worked = attempts.find((attempt) => attempt.delivered)
  const main = worked ?? attempts[0]
  const notes = attempts
    .map((attempt) => attempt.message)
    .filter((note): note is string => Boolean(note))
  return {
    recipientId: recipient.id,
    requested: recipient.channel,
    channel: main.channel,
    delivered: Boolean(worked),
    message: notes.length > 0 ? notes.join(' ') : null,
    attempts: attempts.map((attempt) => ({
      channel: attempt.via,
      delivered: attempt.delivered,
      message: attempt.message,
    })),
  }
}

export async function deliverDocument(
  ctx: DocumentDeliveryContext,
  recipients: DocumentRecipient[],
  at: Date,
): Promise<DocumentDeliveryOutcome[]> {
  let connection: WhatsAppConnection | null = null
  if (recipients.some(wantsWhatsApp)) {
    const found = await DocumentLookupRepository.findConnectedWhatsApp(
      ctx.workspaceId,
    )
    connection = found.ok ? found.value : null
  }

  const outcomes: DocumentDeliveryOutcome[] = []
  for (const recipient of recipients) {
    const attempts: Array<Attempt & { via: 'EMAIL' | 'WHATSAPP' | 'LINK' }> = []
    if (wantsEmail(recipient)) {
      attempts.push({ via: 'EMAIL', ...(await sendEmail(ctx, recipient)) })
    }
    if (wantsWhatsApp(recipient)) {
      attempts.push({
        via: 'WHATSAPP',
        ...(await sendWhatsApp(ctx, recipient, connection)),
      })
    }
    if (attempts.length === 0) {
      attempts.push({
        via: 'LINK',
        channel: 'LINK',
        delivered: true,
        message: null,
      })
    }
    const delivery = summarize(recipient, attempts)

    const marked = await DocumentRecipientRepository.markSent(recipient.id, {
      at,
      channel: delivery.channel,
    })
    outcomes.push({ recipient: marked.ok ? marked.value : recipient, delivery })
  }
  return outcomes
}
