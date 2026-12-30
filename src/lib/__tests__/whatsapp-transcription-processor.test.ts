import type { Job } from 'bullmq'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

const mocks = vi.hoisted(() => ({
  process: vi.fn(),
  add: vi.fn(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/lib/axiom/logger', () => ({ logger: mocks.logger }))
vi.mock('@/src/lib/queue/queues', () => ({
  getWhatsappTranscriptionQueue: () => ({ add: mocks.add }),
}))
vi.mock('@/src/services/whatsapp-transcription.service', () => ({
  WhatsAppTranscriptionService: { process: mocks.process },
}))

import { processWhatsappTranscription } from '../queue/processors/whatsapp-transcription'
import { enqueueTranscription } from '../whatsapp/transcription-queue'

function job(attemptsMade = 0, name = 'transcribe-message') {
  return {
    id: 'j1',
    name,
    attemptsMade,
    opts: { attempts: 3 },
    data: { messageId: 'm1', requested: false },
  } as Job
}

beforeEach(() => vi.clearAllMocks())

describe('processWhatsappTranscription()', () => {
  it('tells the service when no attempt is left', async () => {
    mocks.process.mockResolvedValue(ok({ status: 'done', characters: 7 }))
    await processWhatsappTranscription(job(0))
    await processWhatsappTranscription(job(2))
    expect(mocks.process.mock.calls.map(([, options]) => options)).toEqual([
      { requested: false, lastAttempt: false },
      { requested: false, lastAttempt: true },
    ])
  })

  it('throws on a retry and on a database failure, so the queue tries again', async () => {
    mocks.process.mockResolvedValueOnce(ok({ status: 'retry', detail: '503' }))
    await expect(processWhatsappTranscription(job())).rejects.toThrow('503')
    mocks.process.mockResolvedValueOnce(err(databaseError('down')))
    await expect(processWhatsappTranscription(job())).rejects.toThrow(
      'DATABASE_ERROR',
    )
  })

  it('logs a final failure without throwing', async () => {
    mocks.process.mockResolvedValue(ok({ status: 'failed', reason: '503' }))
    await processWhatsappTranscription(job(2))
    expect(mocks.logger.error).toHaveBeenCalledWith(
      'queue.whatsapp_transcription.failed',
      expect.objectContaining({ messageId: 'm1', reason: '503' }),
    )
  })

  it('refuses an unknown job', async () => {
    await expect(processWhatsappTranscription(job(0, 'x'))).rejects.toThrow(
      'Unknown whatsapp-transcription job',
    )
  })
})

describe('enqueueTranscription()', () => {
  const audio = { id: 'm1', type: 'AUDIO', mediaUrl: 'https://cdn/a' } as const

  it('queues audio only', async () => {
    expect(await enqueueTranscription(audio)).toBe(true)
    expect(await enqueueTranscription({ ...audio, type: 'IMAGE' })).toBe(false)
    expect(await enqueueTranscription({ ...audio, mediaUrl: null })).toBe(false)
    expect(mocks.add.mock.calls).toEqual([
      ['transcribe-message', { messageId: 'm1', requested: false }],
    ])
  })

  it('never breaks the message when the queue is down', async () => {
    mocks.add.mockRejectedValueOnce(new Error('redis down'))
    expect(await enqueueTranscription(audio)).toBe(false)
  })
})
