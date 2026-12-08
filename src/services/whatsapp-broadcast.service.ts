import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import { BLOCKED_MESSAGE } from '@/src/lib/crm-communication-block/normalize'
import { CrmCommunicationBlockService } from '@/src/services/crm-communication-block.service'
import {
  whatsappBroadcastLocked,
  whatsappBroadcastMediaInvalid,
  whatsappBroadcastNoRecipients,
  whatsappBroadcastNotFound,
  whatsappConnectionNotFound,
} from '@/src/errors'
import { WhatsappBroadcastJob } from '@/src/lib/queue/jobs'
import { getWhatsappBroadcastQueue } from '@/src/lib/queue/queues'
import { err, ok, type Result } from '@/src/lib/result'
import {
  type BroadcastMediaKind,
  resolveBroadcastMediaKind,
} from '@/src/lib/whatsapp/broadcast-media'
import { assertCampaignSendAllowed } from '@/src/lib/whatsapp/campaign-quality-gate'
import {
  describeMarketingLiteError,
  fetchMarketingLiteAnalytics,
  metaCredentialsOf,
} from '@/src/lib/whatsapp/marketing-lite'
import { isWhatsAppPhone } from '@/src/lib/whatsapp/phone'
import { WhatsAppSend } from '@/src/lib/whatsapp/send'
import { applyTemplateSendExtras } from '@/src/lib/whatsapp/template-send'
import {
  buildMetaSendComponents,
  extractTemplateFillableFields,
  parseMetaTemplateComponents,
} from '@/src/lib/whatsapp/template-variables'
import type {
  WhatsAppCostContext,
  WhatsAppOutboundMediaType,
  WhatsAppSendResult,
} from '@/src/lib/whatsapp/types'
import {
  toWhatsAppBroadcastListDetailDTO,
  toWhatsAppBroadcastListDTO,
} from '@/src/mappers/whatsapp-broadcast.mapper'
import { WhatsAppBroadcastRepository } from '@/src/repositories/whatsapp-broadcast.repository'
import { WhatsAppConnectionRepository } from '@/src/repositories/whatsapp-connection.repository'
import { WhatsAppContactRepository } from '@/src/repositories/whatsapp-contact.repository'
import { WhatsAppTemplateRepository } from '@/src/repositories/whatsapp-template.repository'
import type { CreateWhatsAppBroadcastDTO } from '@/src/schemas/whatsapp-broadcast.schema'
import type {
  WhatsAppBroadcastListDetailDTO,
  WhatsAppBroadcastListDTO,
} from '@/types/whatsapp-broadcast'
import type { WhatsAppBroadcastMarketingMetricsDTO } from '@/types/whatsapp-broadcast-marketing'
import { assertModuleMember } from './authz'
import { assertFeature } from './feature-flag.service'
import {
  CONTACT_BLOCKED_SKIP,
  WhatsAppContactBlockService,
} from './whatsapp-contact-block.service'
import {
  type PreparedTemplateFlow,
  WhatsAppFlowDispatchService,
} from './whatsapp-flow-dispatch.service'
import { notifyWhatsAppUsers } from './whatsapp-notify'
import { WhatsAppSettingsService } from './whatsapp-settings.service'

const STAGGER_DELAY_MS = 4000

interface TemplateVariableValues {
  header?: Record<number, string>
  body?: Record<number, string>
  buttons?: Record<number, string>
}

/**
 * Resultado do envio a um destinatário (job em background). `skipped` =
 * nada enviado de propósito (destinatário sumiu, já processado ou
 * descadastrado — LGPD); `failed` = o destinatário ficou FAILED.
 */
export type WhatsAppBroadcastSendOutcome =
  | {
      status: 'skipped'
      reason:
        | 'recipient_missing'
        | 'not_pending'
        | 'opted_out'
        | 'no_whatsapp'
        | 'no_phone'
        // zap-block-contacts: the contact is blocked on the list's number.
        | 'blocked'
    }
  | { status: 'failed'; reason: string }
  | { status: 'sent'; providerMessageId: string }
  // Quality gate: nothing was sent, the recipient is still PENDING. Either
  // this job just paused the list or the list was already paused.
  | { status: 'paused'; reason: 'quality_blocked' | 'list_paused' }

const OUTBOUND_MEDIA_TYPE: Record<
  BroadcastMediaKind,
  WhatsAppOutboundMediaType
> = {
  IMAGE: 'image',
  VIDEO: 'video',
  AUDIO: 'audio',
  DOCUMENT: 'document',
}

/**
 * Envia a mídia da lista com o tipo certo (imagem/vídeo/áudio/documento).
 * Listas antigas sem tipo salvo deduzem pela extensão; sem pista, seguem
 * como imagem (comportamento anterior). Áudio não tem legenda em nenhum
 * provedor: a mensagem vai logo depois, como texto.
 */
async function sendBroadcastMedia(
  connection: Parameters<typeof WhatsAppSend.media>[0],
  to: string,
  list: {
    mediaUrl: string
    mediaType: BroadcastMediaKind | null
    mediaMimeType: string | null
    mediaFileName: string | null
    messageBody: string
  },
  cost?: WhatsAppCostContext,
): Promise<Result<WhatsAppSendResult>> {
  const kind =
    list.mediaType ??
    resolveBroadcastMediaKind({
      mimeType: list.mediaMimeType,
      fileName: list.mediaFileName,
      url: list.mediaUrl,
    }) ??
    'IMAGE'
  const type = OUTBOUND_MEDIA_TYPE[kind]

  const sent = await WhatsAppSend.media(
    connection,
    {
      to,
      mediaUrl: list.mediaUrl,
      type,
      ...(type === 'audio' ? {} : { caption: list.messageBody }),
      ...(type === 'document' && list.mediaFileName
        ? { fileName: list.mediaFileName }
        : {}),
    },
    { cost },
  )
  if (!sent.ok || type !== 'audio' || !list.messageBody.trim()) return sent

  const text = await WhatsAppSend.text(
    connection,
    { to, text: list.messageBody },
    { cost },
  )
  if (!text.ok) {
    // O áudio já foi entregue: não marca o destinatário como falha.
    logger.warn('whatsapp.broadcast.audio_caption_failed', {
      component: 'WhatsAppBroadcastService',
      reason: text.error.code,
    })
  }
  return sent
}

/**
 * Quality gate of a broadcast that sends a template: the number or the
 * template RED refuses the start/resume/retry. Text and media broadcasts
 * (no template) and non-Meta connections are never gated.
 */
async function assertBroadcastTemplateSendAllowed(
  workspaceId: string,
  list: { connectionId: string; templateId: string | null },
): Promise<Result<void>> {
  if (!list.templateId) return ok(undefined)
  const connection = await WhatsAppConnectionRepository.findById(
    list.connectionId,
    workspaceId,
  )
  if (!connection.ok) return connection
  if (connection.value?.provider !== 'META') return ok(undefined)
  const template = await WhatsAppTemplateRepository.findById(
    list.templateId,
    workspaceId,
  )
  if (!template.ok) return template
  if (!template.value) return ok(undefined)
  return assertCampaignSendAllowed(
    connection.value,
    template.value,
    'BROADCAST',
  )
}

/**
 * Fecha a lista quando não sobra destinatário PENDING: FAILED se nada foi
 * enviado e houve falha, DONE nos demais casos. A troca de status é
 * condicional (só a partir de QUEUED/RUNNING), então só um dos jobs que
 * terminam juntos fecha a lista — e só ele avisa quem a criou.
 */
async function completeIfDrained(broadcastListId: string): Promise<void> {
  const pending =
    await WhatsAppBroadcastRepository.countPendingRecipients(broadcastListId)
  if (!pending.ok || pending.value > 0) return

  const counts =
    await WhatsAppBroadcastRepository.countRecipientsByStatus(broadcastListId)
  if (!counts.ok) return
  const sent = counts.value.SENT
  const failed = counts.value.FAILED
  const status = sent === 0 && failed > 0 ? 'FAILED' : 'DONE'

  const closed = await WhatsAppBroadcastRepository.closeIfRunning(
    broadcastListId,
    status,
  )
  if (!closed.ok || !closed.value) return
  auditMutation({
    entity: 'whatsapp_broadcast_list',
    action: 'update',
    actorId: null,
    targetId: broadcastListId,
    meta: { status, actor: 'system', via: 'whatsapp_broadcast_job' },
  })

  const list = closed.value
  await notifyWhatsAppUsers({
    workspaceId: list.workspaceId,
    kind: 'WHATSAPP_BROADCAST_FINISHED',
    userIds: [list.createdById],
    title:
      status === 'FAILED'
        ? `Transmissão "${list.name}" falhou`
        : `Transmissão "${list.name}" concluída`,
    body: `${sent} enviada(s), ${failed} com falha.`,
    path: '/zap/transmissoes',
    meta: { broadcastListId, status },
  })
}

export const WhatsAppBroadcastService = {
  async list(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<WhatsAppBroadcastListDTO[]>> {
    const membership = await assertModuleMember(
      actorId,
      workspaceId,
      'COMMUNICATION',
      { resource: 'broadcasts', action: 'VIEW' },
    )
    if (!membership.ok) return membership

    const result =
      await WhatsAppBroadcastRepository.listByWorkspace(workspaceId)
    if (!result.ok) return result

    return ok(result.value.map(toWhatsAppBroadcastListDTO))
  },

  async get(
    actorId: string,
    workspaceId: string,
    id: string,
  ): Promise<Result<WhatsAppBroadcastListDetailDTO>> {
    const membership = await assertModuleMember(
      actorId,
      workspaceId,
      'COMMUNICATION',
      { resource: 'broadcasts', action: 'VIEW' },
    )
    if (!membership.ok) return membership

    const result = await WhatsAppBroadcastRepository.findById(id, workspaceId)
    if (!result.ok) return result
    if (!result.value) return err(whatsappBroadcastNotFound())

    return ok(toWhatsAppBroadcastListDetailDTO(result.value))
  },

  /**
   * Marketing Messages Lite metrics (Z11): how many recipients went through
   * the Lite API and, for those, Meta's sent / delivered / read / clicked
   * totals for the template over the broadcast period. A Meta failure never
   * fails the call: the counters still come back with a reason.
   */
  async marketingMetrics(
    actorId: string,
    workspaceId: string,
    id: string,
  ): Promise<Result<WhatsAppBroadcastMarketingMetricsDTO>> {
    const membership = await assertModuleMember(
      actorId,
      workspaceId,
      'COMMUNICATION',
      { resource: 'broadcasts', action: 'VIEW' },
    )
    if (!membership.ok) return membership

    const list = await WhatsAppBroadcastRepository.findByIdRaw(id)
    if (!list.ok) return list
    if (!list.value || list.value.workspaceId !== workspaceId) {
      return err(whatsappBroadcastNotFound())
    }

    const settings = await WhatsAppSettingsService.getEffective(workspaceId)
    if (!settings.ok) return settings
    const summary = await WhatsAppBroadcastRepository.marketingLiteSummary(id)
    if (!summary.ok) return summary

    const base = {
      enabled: settings.value.marketingLiteEnabled,
      viaMarketingLiteCount: summary.value.count,
    }
    const unavailable = (reason: string) =>
      ok({ ...base, analytics: null, unavailableReason: reason })

    if (summary.value.count === 0 || !list.value.templateId) {
      return unavailable('Esta transmissão não usou a Marketing Messages Lite.')
    }

    const template = await WhatsAppTemplateRepository.findById(
      list.value.templateId,
      workspaceId,
    )
    if (!template.ok) return template
    const connection = await WhatsAppConnectionRepository.findById(
      list.value.connectionId,
      workspaceId,
    )
    if (!connection.ok) return connection
    if (!template.value || !connection.value) {
      return unavailable('O template ou a conexão não existe mais.')
    }

    try {
      const credentials = await metaCredentialsOf(connection.value)
      if (!credentials) {
        return unavailable('A conexão não é da API oficial da Meta.')
      }
      const analytics = await fetchMarketingLiteAnalytics(
        credentials,
        { name: template.value.name, language: template.value.language },
        {
          from: summary.value.first ?? list.value.createdAt,
          to: new Date(),
        },
      )
      return ok({ ...base, analytics, unavailableReason: null })
    } catch (error) {
      logger.warn('whatsapp.broadcast.marketing_metrics_failed', {
        component: 'WhatsAppBroadcastService',
        broadcastId: id,
        reason: error instanceof Error ? error.message : 'unknown',
      })
      return unavailable(describeMarketingLiteError(error))
    }
  },

  async create(
    actorId: string,
    workspaceId: string,
    dto: CreateWhatsAppBroadcastDTO,
  ): Promise<Result<WhatsAppBroadcastListDetailDTO>> {
    const membership = await assertModuleMember(
      actorId,
      workspaceId,
      'COMMUNICATION',
      { resource: 'broadcasts', action: 'CREATE' },
    )
    if (!membership.ok) return membership
    const feature = await assertFeature(workspaceId, 'communication.broadcasts')
    if (!feature.ok) return feature

    const connection = await WhatsAppConnectionRepository.findById(
      dto.connectionId,
      workspaceId,
    )
    if (!connection.ok) return connection
    if (!connection.value) return err(whatsappConnectionNotFound())

    const requestedIds = Array.from(new Set(dto.contactIds))
    // Opt-out LGPD: descadastrados (e contatos de outro workspace) saem na
    // própria query — a UI só reflete, não é a barreira.
    const eligible = await WhatsAppContactRepository.listBroadcastEligibleIds(
      workspaceId,
      requestedIds,
    )
    if (!eligible.ok) return eligible
    const uniqueContactIds = eligible.value
    if (uniqueContactIds.length === 0) {
      return err(whatsappBroadcastNoRecipients())
    }

    const mediaType = dto.mediaUrl
      ? resolveBroadcastMediaKind({
          mimeType: dto.mediaMimeType,
          fileName: dto.mediaFileName,
          url: dto.mediaUrl,
        })
      : null
    if (dto.mediaUrl && !mediaType) {
      return err(
        whatsappBroadcastMediaInvalid(
          'Não foi possível identificar o tipo da mídia. Envie imagem, vídeo, áudio ou documento.',
        ),
      )
    }

    const result = await WhatsAppBroadcastRepository.create(
      {
        workspaceId,
        connectionId: dto.connectionId,
        name: dto.name,
        messageBody: dto.messageBody,
        mediaUrl: dto.mediaUrl,
        mediaType,
        mediaMimeType: dto.mediaUrl ? (dto.mediaMimeType ?? null) : null,
        mediaFileName: dto.mediaUrl ? (dto.mediaFileName ?? null) : null,
        skipNoWhatsapp: dto.skipNoWhatsapp ?? false,
        createdById: actorId,
      },
      uniqueContactIds,
    )
    if (!result.ok) return result

    auditMutation({
      entity: 'whatsapp_broadcast_list',
      action: 'create',
      actorId,
      targetId: result.value.id,
      meta: {
        recipients: uniqueContactIds.length,
        excluded: requestedIds.length - uniqueContactIds.length,
        mediaType,
      },
    })

    return ok(toWhatsAppBroadcastListDetailDTO(result.value))
  },

  async start(
    actorId: string,
    workspaceId: string,
    id: string,
  ): Promise<Result<WhatsAppBroadcastListDetailDTO>> {
    const membership = await assertModuleMember(
      actorId,
      workspaceId,
      'COMMUNICATION',
      { resource: 'broadcasts', action: 'CREATE' },
    )
    if (!membership.ok) return membership
    const feature = await assertFeature(workspaceId, 'communication.broadcasts')
    if (!feature.ok) return feature

    const existing = await WhatsAppBroadcastRepository.findById(id, workspaceId)
    if (!existing.ok) return existing
    if (!existing.value) return err(whatsappBroadcastNotFound())
    if (existing.value.status !== 'DRAFT') return err(whatsappBroadcastLocked())

    // Quality gate: no start while the number or the template is RED.
    const allowed = await assertBroadcastTemplateSendAllowed(
      workspaceId,
      existing.value,
    )
    if (!allowed.ok) return allowed

    // Quem se descadastrou entre a criação da lista e o disparo não recebe.
    const optedOut = existing.value.recipients.filter(
      (recipient) => recipient.contact.broadcastOptedOutAt !== null,
    )
    const listed = await CrmCommunicationBlockService.filterBlocked(
      workspaceId,
      existing.value.recipients.map((recipient) => ({
        key: recipient.id,
        phone: recipient.contact.waId,
      })),
      { channel: 'WHATSAPP', legacyOptOut: false },
    )
    if (!listed.ok) return listed
    const sendable = existing.value.recipients.filter(
      (recipient) =>
        recipient.contact.broadcastOptedOutAt === null &&
        !listed.value.has(recipient.id) &&
        // Already skipped (e.g. no WhatsApp, marked by a "tem zap?" check).
        recipient.status === 'PENDING',
    )
    const toSkip = [
      ...optedOut.map((recipient) => recipient.id),
      ...listed.value.keys(),
    ]
    if (toSkip.length > 0) {
      const skipped =
        await WhatsAppBroadcastRepository.markRecipientsSkipped(toSkip)
      if (!skipped.ok) return skipped
    }

    // "Pular sem WhatsApp": only contacts already checked and found without
    // WhatsApp are skipped; never-checked ones are still sent.
    const noWhatsapp = existing.value.skipNoWhatsapp
      ? sendable.filter((recipient) => recipient.contact.hasWhatsapp === false)
      : []
    if (noWhatsapp.length > 0) {
      const skipped =
        await WhatsAppBroadcastRepository.skipPendingWithoutWhatsapp(id)
      if (!skipped.ok) return skipped
    }
    const noWhatsappIds = new Set(noWhatsapp.map((recipient) => recipient.id))
    const toSend = sendable.filter(
      (recipient) => !noWhatsappIds.has(recipient.id),
    )

    const queue = getWhatsappBroadcastQueue()
    await queue.addBulk(
      toSend.map((recipient, index) => ({
        name: WhatsappBroadcastJob.SendBroadcastMessage,
        data: { broadcastListId: id, recipientId: recipient.id },
        opts: { delay: index * STAGGER_DELAY_MS },
      })),
    )

    const updated = await WhatsAppBroadcastRepository.updateStatus(
      id,
      toSend.length > 0 ? 'RUNNING' : 'DONE',
    )
    if (!updated.ok) return updated

    auditMutation({
      entity: 'whatsapp_broadcast_list',
      action: 'start',
      actorId,
      targetId: id,
      meta: {
        recipients: toSend.length,
        skipped: toSkip.length,
        skippedNoWhatsapp: noWhatsapp.length,
      },
    })

    const fresh = await WhatsAppBroadcastRepository.findById(id, workspaceId)
    if (!fresh.ok) return fresh
    if (!fresh.value) return err(whatsappBroadcastNotFound())

    return ok(toWhatsAppBroadcastListDetailDTO(fresh.value))
  },
  /**
   * Stops a list that is queued or running: every recipient still PENDING is
   * skipped ("Envio cancelado"), so the jobs already in the queue become
   * no-ops. Already-sent messages are not affected.
   */
  async cancel(
    actorId: string,
    workspaceId: string,
    id: string,
  ): Promise<Result<WhatsAppBroadcastListDetailDTO>> {
    const membership = await assertModuleMember(
      actorId,
      workspaceId,
      'COMMUNICATION',
      { resource: 'broadcasts', action: 'CREATE' },
    )
    if (!membership.ok) return membership

    const existing = await WhatsAppBroadcastRepository.findById(id, workspaceId)
    if (!existing.ok) return existing
    if (!existing.value) return err(whatsappBroadcastNotFound())
    if (
      existing.value.status !== 'QUEUED' &&
      existing.value.status !== 'RUNNING' &&
      existing.value.status !== 'PAUSED'
    ) {
      return err(
        whatsappBroadcastLocked(
          'Só dá para cancelar um envio que está agendado, em andamento ou pausado.',
        ),
      )
    }

    const cancelled =
      await WhatsAppBroadcastRepository.cancelPendingRecipients(id)
    if (!cancelled.ok) return cancelled
    const closed = await WhatsAppBroadcastRepository.updateStatus(id, 'DONE')
    if (!closed.ok) return closed

    auditMutation({
      entity: 'whatsapp_broadcast_list',
      action: 'update',
      actorId,
      targetId: id,
      meta: { status: 'DONE', cancelledRecipients: cancelled.value },
    })

    const fresh = await WhatsAppBroadcastRepository.findById(id, workspaceId)
    if (!fresh.ok) return fresh
    if (!fresh.value) return err(whatsappBroadcastNotFound())
    return ok(toWhatsAppBroadcastListDetailDTO(fresh.value))
  },

  /** Sends again to the recipients that failed (list must be finished). */
  async retryFailed(
    actorId: string,
    workspaceId: string,
    id: string,
    recipientIds?: string[],
  ): Promise<Result<WhatsAppBroadcastListDetailDTO>> {
    const membership = await assertModuleMember(
      actorId,
      workspaceId,
      'COMMUNICATION',
      { resource: 'broadcasts', action: 'CREATE' },
    )
    if (!membership.ok) return membership
    const feature = await assertFeature(workspaceId, 'communication.broadcasts')
    if (!feature.ok) return feature

    const existing = await WhatsAppBroadcastRepository.findById(id, workspaceId)
    if (!existing.ok) return existing
    if (!existing.value) return err(whatsappBroadcastNotFound())
    if (
      existing.value.status !== 'DONE' &&
      existing.value.status !== 'FAILED'
    ) {
      return err(
        whatsappBroadcastLocked(
          'Espere o envio terminar para reenviar os que falharam.',
        ),
      )
    }

    // Quality gate: resending is a new bulk template send.
    const allowed = await assertBroadcastTemplateSendAllowed(
      workspaceId,
      existing.value,
    )
    if (!allowed.ok) return allowed

    const reset = await WhatsAppBroadcastRepository.resetFailedRecipients(
      id,
      recipientIds,
    )
    if (!reset.ok) return reset
    if (reset.value.length === 0) {
      return err(
        whatsappBroadcastNoRecipients(
          'Nenhum destinatário falhou nesta lista.',
        ),
      )
    }

    const queue = getWhatsappBroadcastQueue()
    await queue.addBulk(
      reset.value.map((recipientId, index) => ({
        name: WhatsappBroadcastJob.SendBroadcastMessage,
        data: { broadcastListId: id, recipientId },
        opts: { delay: index * STAGGER_DELAY_MS },
      })),
    )
    const running = await WhatsAppBroadcastRepository.updateStatus(
      id,
      'RUNNING',
    )
    if (!running.ok) return running

    auditMutation({
      entity: 'whatsapp_broadcast_list',
      action: 'update',
      actorId,
      targetId: id,
      meta: {
        status: 'RUNNING',
        retriedRecipients: reset.value.length,
        ...(recipientIds ? { selected: true } : {}),
      },
    })

    const fresh = await WhatsAppBroadcastRepository.findById(id, workspaceId)
    if (!fresh.ok) return fresh
    if (!fresh.value) return err(whatsappBroadcastNotFound())
    return ok(toWhatsAppBroadcastListDetailDTO(fresh.value))
  },

  /**
   * Continues a list paused by the quality gate. Refused (with the gate's
   * error) while the number or the template is still RED. Recipients that
   * stayed PENDING are queued again; scheduled (CSV) lists go back to QUEUED
   * and the schedule tick picks the due ones up.
   */
  async resume(
    actorId: string,
    workspaceId: string,
    id: string,
  ): Promise<Result<WhatsAppBroadcastListDetailDTO>> {
    const membership = await assertModuleMember(
      actorId,
      workspaceId,
      'COMMUNICATION',
      { resource: 'broadcasts', action: 'CREATE' },
    )
    if (!membership.ok) return membership
    const feature = await assertFeature(workspaceId, 'communication.broadcasts')
    if (!feature.ok) return feature

    const existing = await WhatsAppBroadcastRepository.findById(id, workspaceId)
    if (!existing.ok) return existing
    if (!existing.value) return err(whatsappBroadcastNotFound())
    if (existing.value.status !== 'PAUSED') {
      return err(
        whatsappBroadcastLocked('Só dá para continuar um envio pausado.'),
      )
    }

    const allowed = await assertBroadcastTemplateSendAllowed(
      workspaceId,
      existing.value,
    )
    if (!allowed.ok) return allowed

    const pending = existing.value.recipients.filter(
      (recipient) => recipient.status === 'PENDING',
    )
    const scheduled = pending.some((recipient) => recipient.scheduledAt)
    const resumed = await WhatsAppBroadcastRepository.resumePaused(
      id,
      scheduled ? 'QUEUED' : 'RUNNING',
    )
    if (!resumed.ok) return resumed
    if (!resumed.value) {
      return err(
        whatsappBroadcastLocked('Só dá para continuar um envio pausado.'),
      )
    }

    if (!scheduled && pending.length > 0) {
      await getWhatsappBroadcastQueue().addBulk(
        pending.map((recipient, index) => ({
          name: WhatsappBroadcastJob.SendBroadcastMessage,
          data: { broadcastListId: id, recipientId: recipient.id },
          opts: { delay: index * STAGGER_DELAY_MS },
        })),
      )
    }
    if (pending.length === 0) await completeIfDrained(id)

    auditMutation({
      entity: 'whatsapp_broadcast_list',
      action: 'update',
      actorId,
      targetId: id,
      meta: {
        status: scheduled ? 'QUEUED' : 'RUNNING',
        resumed: true,
        pendingRecipients: pending.length,
      },
    })

    const fresh = await WhatsAppBroadcastRepository.findById(id, workspaceId)
    if (!fresh.ok) return fresh
    if (!fresh.value) return err(whatsappBroadcastNotFound())
    return ok(toWhatsAppBroadcastListDetailDTO(fresh.value))
  },

  /**
   * Envia a mensagem da lista a um destinatário. Fluxo de sistema (job em
   * background, sem usuário): revalida o opt-out LGPD no momento do envio
   * (quem respondeu SAIR depois de enfileirado vira SKIPPED) e fecha a lista
   * quando não resta ninguém pendente.
   */
  async sendToRecipient(
    broadcastListId: string,
    recipientId: string,
  ): Promise<Result<WhatsAppBroadcastSendOutcome>> {
    const found =
      await WhatsAppBroadcastRepository.findRecipientById(recipientId)
    if (!found.ok) return found
    const recipient = found.value
    if (!recipient) {
      return ok({ status: 'skipped', reason: 'recipient_missing' })
    }
    if (recipient.status !== 'PENDING') {
      return ok({ status: 'skipped', reason: 'not_pending' })
    }
    // Held by the quality gate: leave the recipient PENDING for the resume.
    if (recipient.broadcastList.status === 'PAUSED') {
      return ok({ status: 'paused', reason: 'list_paused' })
    }

    // Opt-out LGPD: o contato pode ter respondido SAIR depois que o job foi
    // enfileirado (inclusive nos agendados por planilha) — nunca envia.
    if (recipient.contact.broadcastOptedOutAt) {
      const skipped = await WhatsAppBroadcastRepository.markRecipientsSkipped([
        recipientId,
      ])
      if (!skipped.ok) return skipped
      await completeIfDrained(broadcastListId)
      return ok({ status: 'skipped', reason: 'opted_out' })
    }

    // Contact known only by its BSUID (WhatsApp username): bulk sends go to
    // phone numbers — the Marketing Messages API for BSUIDs is not wired.
    if (!isWhatsAppPhone(recipient.contact.waId)) {
      const skipped = await WhatsAppBroadcastRepository.updateRecipientStatus(
        recipientId,
        { status: 'SKIPPED', errorMessage: 'Contato sem telefone' },
      )
      if (!skipped.ok) return skipped
      await completeIfDrained(broadcastListId)
      return ok({ status: 'skipped', reason: 'no_phone' })
    }

    const list = recipient.broadcastList
    // "Pular sem WhatsApp": revalidated at send time too (covers scheduled
    // CSV lists and checks made after the list was queued).
    if (list.skipNoWhatsapp && recipient.contact.hasWhatsapp === false) {
      const skipped =
        await WhatsAppBroadcastRepository.markRecipientNoWhatsapp(recipientId)
      if (!skipped.ok) return skipped
      await completeIfDrained(broadcastListId)
      return ok({ status: 'skipped', reason: 'no_whatsapp' })
    }

    const connection = await WhatsAppConnectionRepository.findById(
      list.connectionId,
      list.workspaceId,
    )
    if (!connection.ok) return connection
    if (!connection.value) {
      const failed = await WhatsAppBroadcastRepository.updateRecipientStatus(
        recipientId,
        { status: 'FAILED', errorMessage: 'Conexão não encontrada' },
      )
      if (!failed.ok) return failed
      return ok({ status: 'failed', reason: 'connection_missing' })
    }

    // Contact blocked on this number (zap-block-contacts): skipped with the
    // reason, the rest of the list keeps going.
    const blocked = await WhatsAppContactBlockService.isBlocked(
      connection.value,
      recipient.contact.waId,
    )
    if (!blocked.ok) return blocked
    if (blocked.value) {
      const skipped = await WhatsAppBroadcastRepository.updateRecipientStatus(
        recipientId,
        { status: 'SKIPPED', errorMessage: CONTACT_BLOCKED_SKIP },
      )
      if (!skipped.ok) return skipped
      await completeIfDrained(broadcastListId)
      return ok({ status: 'skipped', reason: 'blocked' })
    }

    const listed = await CrmCommunicationBlockService.isBlocked(
      list.workspaceId,
      {
        phone: recipient.contact.waId,
        channel: 'WHATSAPP',
        legacyOptOut: false,
      },
    )
    if (!listed.ok) return listed
    if (listed.value) {
      const skipped = await WhatsAppBroadcastRepository.updateRecipientStatus(
        recipientId,
        { status: 'SKIPPED', errorMessage: BLOCKED_MESSAGE },
      )
      if (!skipped.ok) return skipped
      await completeIfDrained(broadcastListId)
      return ok({ status: 'skipped', reason: 'blocked' })
    }

    let sendResult: Result<WhatsAppSendResult>
    let viaMarketingLite = false
    let flowSend: PreparedTemplateFlow | null = null
    if (list.templateId) {
      const template = await WhatsAppTemplateRepository.findById(
        list.templateId,
        list.workspaceId,
      )
      if (!template.ok) return template
      if (!template.value) {
        const failed = await WhatsAppBroadcastRepository.updateRecipientStatus(
          recipientId,
          { status: 'FAILED', errorMessage: 'Template não encontrado' },
        )
        if (!failed.ok) return failed
        return ok({ status: 'failed', reason: 'template_missing' })
      }

      // Quality gate: a number or template that turned RED pauses the whole
      // list before anything else is sent; recipients stay PENDING.
      const quality =
        connection.value.provider === 'META'
          ? await assertCampaignSendAllowed(
              connection.value,
              template.value,
              'BROADCAST',
            )
          : ok(undefined)
      if (!quality.ok) {
        const paused = await WhatsAppBroadcastRepository.pauseIfActive(
          broadcastListId,
          quality.error.message,
        )
        if (!paused.ok) return paused
        if (paused.value) {
          logger.warn('whatsapp.broadcast.quality_blocked', {
            component: 'WhatsAppBroadcastService',
            broadcastListId,
            workspaceId: list.workspaceId,
            subject: (quality.error.details as { subject?: string } | undefined)
              ?.subject,
          })
          auditMutation({
            entity: 'whatsapp_broadcast_list',
            action: 'update',
            actorId: null,
            targetId: broadcastListId,
            meta: {
              status: 'PAUSED',
              actor: 'system',
              via: 'whatsapp_quality_gate',
            },
          })
          await notifyWhatsAppUsers({
            workspaceId: list.workspaceId,
            kind: 'WHATSAPP_BROADCAST_FINISHED',
            userIds: [list.createdById],
            title: `Transmissão "${list.name}" pausada`,
            body: 'A qualidade do número ou do template ficou baixa na Meta. Os envios restantes aguardam você continuar.',
            path: '/zap/transmissoes',
            meta: { broadcastListId, status: 'PAUSED' },
          })
        }
        return ok({ status: 'paused', reason: 'quality_blocked' })
      }

      const fields = extractTemplateFillableFields(
        parseMetaTemplateComponents(template.value.components as unknown[]),
      )
      const values = (recipient.variableValues ?? {}) as TemplateVariableValues
      const components = buildMetaSendComponents(fields, {
        header: values.header ?? {},
        body: values.body ?? {},
        buttons: values.buttons ?? {},
      })

      // A template with a FLOW button (Z3): every recipient gets its own
      // token (the answer finds its send) and the prefilled first screen.
      if (connection.value.provider === 'META') {
        const prepared =
          await WhatsAppFlowDispatchService.prepareTemplateButton(
            list.workspaceId,
            template.value.components,
            {
              id: recipient.contact.id,
              name: recipient.contact.name,
              waId: recipient.contact.waId,
            },
          )
        if (!prepared.ok) return prepared
        flowSend = prepared.value
        if (flowSend) components.push(flowSend.component)
      }

      // Marketing Messages Lite (Z11): only marketing templates on Meta
      // connections, and only when the workspace turned it on.
      let marketingLite: { cloudApiFallback: boolean } | undefined
      if (
        connection.value.provider === 'META' &&
        template.value.category.toUpperCase() === 'MARKETING'
      ) {
        const settings = await WhatsAppSettingsService.getEffective(
          list.workspaceId,
        )
        if (!settings.ok) return settings
        if (settings.value.marketingLiteEnabled) {
          marketingLite = {
            cloudApiFallback: settings.value.marketingLiteCloudFallback,
          }
          viaMarketingLite = true
        }
      }

      sendResult = await WhatsAppSend.template(
        connection.value,
        {
          to: recipient.contact.waId,
          templateName: template.value.name,
          language: template.value.language,
          components: applyTemplateSendExtras(template.value, components)
            .components,
          ...(marketingLite ? { marketingLite } : {}),
        },
        {
          cost: {
            source: 'BROADCAST',
            broadcastId: list.id,
            templateCategory: template.value.category,
            ...(marketingLite ? { viaMarketingLite: true } : {}),
          },
        },
      )
    } else {
      const cost: WhatsAppCostContext = {
        source: 'BROADCAST',
        broadcastId: list.id,
      }
      sendResult = list.mediaUrl
        ? await sendBroadcastMedia(
            connection.value,
            recipient.contact.waId,
            {
              mediaUrl: list.mediaUrl,
              mediaType: list.mediaType,
              mediaMimeType: list.mediaMimeType,
              mediaFileName: list.mediaFileName,
              messageBody: list.messageBody,
            },
            cost,
          )
        : await WhatsAppSend.text(
            connection.value,
            { to: recipient.contact.waId, text: list.messageBody },
            { cost },
          )
    }

    // The number's spending cap (ADR 0064) blocks every paid send left: the
    // remaining recipients fail now with the same reason instead of one by one.
    if (
      !sendResult.ok &&
      sendResult.error.code === 'WHATSAPP_SPEND_CAP_REACHED'
    ) {
      const stopped = await WhatsAppBroadcastRepository.failPendingRecipients(
        broadcastListId,
        sendResult.error.message,
      )
      if (!stopped.ok) return stopped
      logger.warn('whatsapp.broadcast.spend_cap_reached', {
        component: 'WhatsAppBroadcastService',
        broadcastListId,
        recipients: stopped.value,
      })
      await completeIfDrained(broadcastListId)
      return ok({ status: 'failed', reason: sendResult.error.code })
    }

    const recorded = sendResult.ok
      ? await WhatsAppBroadcastRepository.updateRecipientStatus(recipientId, {
          status: 'SENT',
          providerMessageId: sendResult.value.providerMessageId,
          sentAt: new Date(),
          ...(viaMarketingLite ? { viaMarketingLite } : {}),
        })
      : await WhatsAppBroadcastRepository.updateRecipientStatus(recipientId, {
          status: 'FAILED',
          errorMessage: sendResult.error.message,
        })
    if (sendResult.ok && flowSend) {
      await WhatsAppFlowDispatchService.recordSent({
        workspaceId: list.workspaceId,
        flowId: flowSend.flow.id,
        contactId: recipient.contact.id,
        flowToken: flowSend.flowToken,
      })
    }
    // Já enviado: não devolve erro (o job tentaria de novo e duplicaria o
    // envio) — só registra para investigação.
    if (!recorded.ok) {
      logger.error('whatsapp.broadcast.recipient_status_update_failed', {
        component: 'WhatsAppBroadcastService',
        recipientId,
        reason: recorded.error.code,
      })
    }

    await completeIfDrained(broadcastListId)

    return ok(
      sendResult.ok
        ? {
            status: 'sent',
            providerMessageId: sendResult.value.providerMessageId,
          }
        : { status: 'failed', reason: sendResult.error.code },
    )
  },

  /**
   * Tick das transmissões agendadas (importadas por planilha): enfileira os
   * destinatários vencidos. Fluxo de sistema.
   */
  async enqueueDueScheduledRecipients(
    now: Date,
  ): Promise<Result<{ due: number }>> {
    const due =
      await WhatsAppBroadcastRepository.listDueScheduledRecipients(now)
    if (!due.ok) return due

    await getWhatsappBroadcastQueue().addBulk(
      due.value.map((recipient) => ({
        name: WhatsappBroadcastJob.SendBroadcastMessage,
        data: {
          broadcastListId: recipient.broadcastListId,
          recipientId: recipient.id,
        },
        // jobId determinístico: evita reenfileirar o mesmo destinatário se o
        // tick rodar de novo antes do job anterior sair de PENDING (BullMQ
        // recusa duplicar um jobId ainda ativo/esperando na fila).
        opts: { jobId: `broadcast-recipient-${recipient.id}` },
      })),
    )

    return ok({ due: due.value.length })
  },
}
