import type { WhatsAppMessage } from '@prisma/client'
import { logger } from '@/lib/axiom/logger'
import { WhatsappTranscriptionJob } from '@/src/lib/queue/jobs'
import { getWhatsappTranscriptionQueue } from '@/src/lib/queue/queues'

/**
 * Queues the transcription of an audio message; anything else is ignored.
 * Never throws: the message was already sent or received.
 */
export async function enqueueTranscription(
  message: Pick<WhatsAppMessage, 'id' | 'type' | 'mediaUrl'>,
  options: { requested: boolean } = { requested: false },
): Promise<boolean> {
  if (message.type !== 'AUDIO' || !message.mediaUrl) return false
  try {
    await getWhatsappTranscriptionQueue().add(
      WhatsappTranscriptionJob.TranscribeMessage,
      { messageId: message.id, requested: options.requested },
    )
    return true
  } catch (error) {
    logger.error('whatsapp.transcription.enqueue_failed', {
      component: 'WhatsAppTranscription',
      messageId: message.id,
      message: error instanceof Error ? error.message : String(error),
    })
    return false
  }
}
