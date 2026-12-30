import type { WhatsAppMessage, WhatsAppTranscriptStatus } from '@prisma/client'
import { logger } from '@/lib/axiom/logger'
import {
  aiProviderUnavailable,
  validationError,
  whatsappProviderError,
} from '@/src/errors'
import { aiDisabled } from '@/src/errors/app-error'
import { getOpenAiClient } from '@/src/lib/ai'
import {
  priceTranscription,
  TRANSCRIPTION_MODEL,
  transcribeAudio,
} from '@/src/lib/ai/transcription'
import { err, ok, type Result } from '@/src/lib/result'
import { readInboundMedia } from '@/src/lib/whatsapp/media'
import { publishWhatsAppEvent } from '@/src/lib/whatsapp/realtime'
import { transcribableExtension } from '@/src/lib/whatsapp/transcript'
import { enqueueTranscription } from '@/src/lib/whatsapp/transcription-queue'
import { toEffectiveAiSettings } from '@/src/mappers/ai-settings.mapper'
import { toWhatsAppMessageDTO } from '@/src/mappers/whatsapp-message.mapper'
import { toWhatsAppSettingsDTO } from '@/src/mappers/whatsapp-settings.mapper'
import {
  AiUsageRepository,
  WorkspaceAiSettingsRepository,
} from '@/src/repositories/ai-settings.repository'
import { WhatsAppMessageRepository } from '@/src/repositories/whatsapp-message.repository'
import { WhatsAppSettingsRepository } from '@/src/repositories/whatsapp-settings.repository'
import type { WhatsAppMessageDTO } from '@/types/whatsapp-message'
import { AiUsageService, type PreparedAiCall } from './ai-usage.service'

export type WhatsAppTranscriptionOutcome =
  | { status: 'skipped'; reason: string }
  | { status: 'retry'; detail: string }
  | { status: 'failed'; reason: string }
  | { status: 'empty' }
  | { status: 'done'; characters: number }

interface TranscriptionAccess {
  prepared: PreparedAiCall
  client: NonNullable<ReturnType<typeof getOpenAiClient>>
}

/** The AI switch, the OpenAI key and the monthly quota of the workspace. */
async function access(
  workspaceId: string,
): Promise<Result<TranscriptionAccess>> {
  const settings =
    await WorkspaceAiSettingsRepository.findByWorkspace(workspaceId)
  if (!settings.ok) return settings
  if (!toEffectiveAiSettings(settings.value).aiEnabled) return err(aiDisabled())

  const client = getOpenAiClient()
  if (!client) return err(aiProviderUnavailable())

  const prepared = await AiUsageService.prepare(
    workspaceId,
    'WHATSAPP_TRANSCRIPTION',
  )
  if (!prepared.ok) return prepared
  return ok({ prepared: prepared.value, client })
}

async function isAutomatic(workspaceId: string): Promise<Result<boolean>> {
  const settings = await WhatsAppSettingsRepository.findByWorkspace(workspaceId)
  if (!settings.ok) return settings
  return ok(
    toWhatsAppSettingsDTO(workspaceId, settings.value)
      .audioTranscriptionEnabled,
  )
}

async function save(
  message: WhatsAppMessage,
  transcriptStatus: WhatsAppTranscriptStatus,
  transcript: string | null = null,
): Promise<Result<WhatsAppMessageDTO>> {
  const updated = await WhatsAppMessageRepository.update(message.id, {
    transcriptStatus,
    transcript,
  })
  if (!updated.ok) return updated
  const dto = toWhatsAppMessageDTO(updated.value)
  await publishWhatsAppEvent(message.workspaceId, {
    type: 'message.updated',
    conversationId: message.conversationId,
    message: dto,
  })
  return ok(dto)
}

async function fail(
  message: WhatsAppMessage,
  reason: string,
): Promise<Result<WhatsAppTranscriptionOutcome>> {
  const saved = await save(message, 'FAILED')
  if (!saved.ok) return saved
  return ok({ status: 'failed', reason })
}

async function recordCost(
  message: WhatsAppMessage,
  prepared: PreparedAiCall,
  seconds: number,
): Promise<void> {
  const saved = await AiUsageRepository.record({
    workspaceId: message.workspaceId,
    userId: null,
    feature: 'WHATSAPP_TRANSCRIPTION',
    provider: 'openai',
    model: TRANSCRIPTION_MODEL,
    inputTokens: 0,
    outputTokens: 0,
    costUsd: priceTranscription(seconds, prepared.costMargin ?? 1),
    module: 'COMMUNICATION',
  })
  if (saved.ok) return
  logger.error('whatsapp.transcription.usage_failed', {
    component: 'WhatsAppTranscriptionService',
    workspaceId: message.workspaceId,
    messageId: message.id,
    message: saved.error.message,
  })
}

/** Turns the audio messages of a conversation into text (ADR 0106). */
export const WhatsAppTranscriptionService = {
  /** Someone asked for this one: works even with the automatic switch off. */
  async request(message: WhatsAppMessage): Promise<Result<WhatsAppMessageDTO>> {
    if (message.type !== 'AUDIO' || !message.mediaUrl) {
      return err(validationError('Só mensagens de áudio podem ser transcritas'))
    }
    if (
      message.transcriptStatus === 'DONE' ||
      message.transcriptStatus === 'PENDING'
    ) {
      return ok(toWhatsAppMessageDTO(message))
    }
    const allowed = await access(message.workspaceId)
    if (!allowed.ok) return allowed

    const pending = await save(message, 'PENDING')
    if (!pending.ok) return pending
    if (await enqueueTranscription(message, { requested: true })) return pending

    const failed = await save(message, 'FAILED')
    if (!failed.ok) return failed
    return err(
      whatsappProviderError(
        'Não foi possível iniciar a transcrição. Tente de novo.',
      ),
    )
  },

  /**
   * Background job. `retry` asks the queue for another attempt; the last one
   * leaves the message as `FAILED`, so the conversation offers to try again.
   */
  async process(
    messageId: string,
    options: { requested: boolean; lastAttempt: boolean },
  ): Promise<Result<WhatsAppTranscriptionOutcome>> {
    const found = await WhatsAppMessageRepository.findById(messageId)
    if (!found.ok) return found
    const message = found.value
    if (message?.type !== 'AUDIO' || !message.mediaUrl || message.deletedAt) {
      return ok({ status: 'skipped', reason: 'not_transcribable' })
    }
    if (message.transcriptStatus === 'DONE') {
      return ok({ status: 'skipped', reason: 'already_done' })
    }

    const started = options.requested || message.transcriptStatus === 'PENDING'
    if (!started) {
      const automatic = await isAutomatic(message.workspaceId)
      if (!automatic.ok) return automatic
      if (!automatic.value) {
        return ok({ status: 'skipped', reason: 'transcription_disabled' })
      }
    }

    const allowed = await access(message.workspaceId)
    if (!allowed.ok) {
      if (allowed.error.code === 'DATABASE_ERROR') return allowed
      return started
        ? fail(message, allowed.error.code)
        : ok({ status: 'skipped', reason: allowed.error.code })
    }

    if (message.transcriptStatus !== 'PENDING') {
      const pending = await save(message, 'PENDING')
      if (!pending.ok) return pending
    }

    let transcription: Awaited<ReturnType<typeof transcribeAudio>>
    try {
      const audio = await readInboundMedia(
        message.workspaceId,
        message.mediaUrl,
      )
      if (!audio) throw new Error('audio_unavailable')
      const extension = transcribableExtension(audio)
      if (!extension) return fail(message, 'unsupported_format')
      transcription = await transcribeAudio(
        allowed.value.client,
        audio,
        `audio.${extension}`,
      )
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      return options.lastAttempt
        ? fail(message, detail)
        : ok({ status: 'retry', detail })
    }

    await recordCost(
      message,
      allowed.value.prepared,
      transcription?.durationSeconds ?? 0,
    )
    const saved = await save(
      message,
      transcription ? 'DONE' : 'EMPTY',
      transcription?.text,
    )
    if (!saved.ok) return saved
    return ok(
      transcription
        ? { status: 'done', characters: transcription.text.length }
        : { status: 'empty' },
    )
  },
}
