import type { Job } from 'bullmq'
import { logger } from '@/lib/axiom/logger'
import { WhatsAppTranscriptionService } from '@/src/services/whatsapp-transcription.service'
import {
  WhatsappTranscriptionJob,
  type WhatsappTranscriptionJobPayload,
} from '../jobs'

async function processTranscribeMessage(
  job: Job<WhatsappTranscriptionJobPayload['transcribe-message']>,
): Promise<void> {
  const { messageId, requested } = job.data
  const base = { component: 'WhatsappTranscription', jobId: job.id, messageId }

  const result = await WhatsAppTranscriptionService.process(messageId, {
    requested,
    lastAttempt: job.attemptsMade + 1 >= (job.opts.attempts ?? 1),
  })
  if (!result.ok) {
    throw new Error(`Failed to transcribe audio: ${result.error.code}`)
  }

  const outcome = result.value
  if (outcome.status === 'retry') {
    throw new Error(`Failed to transcribe audio: ${outcome.detail}`)
  }
  if (outcome.status === 'failed') {
    logger.error('queue.whatsapp_transcription.failed', {
      ...base,
      reason: outcome.reason,
    })
    return
  }
  logger.info(`queue.whatsapp_transcription.${outcome.status}`, {
    ...base,
    ...outcome,
  })
}

export async function processWhatsappTranscription(job: Job): Promise<void> {
  if (job.name !== WhatsappTranscriptionJob.TranscribeMessage) {
    throw new Error(
      `Unknown whatsapp-transcription job: ${job.name} (id=${job.id ?? 'unknown'})`,
    )
  }
  return processTranscribeMessage(
    job as Job<WhatsappTranscriptionJobPayload['transcribe-message']>,
  )
}
