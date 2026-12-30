import type { WhatsAppMessage } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeWorkspaceAiSettings } from '@/src/__tests__/factories/ai-settings.factory'
import { createFakeWhatsAppMessage } from '@/src/__tests__/factories/whatsapp-message.factory'
import { createFakeWhatsAppSettings } from '@/src/__tests__/factories/whatsapp-settings.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { aiQuotaExceeded, databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

const mocks = vi.hoisted(() => ({
  getOpenAiClient: vi.fn(),
  transcribe: vi.fn(),
  readMedia: vi.fn(),
  enqueue: vi.fn(),
}))
vi.mock('@/src/lib/ai', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/src/lib/ai')>()),
  getOpenAiClient: mocks.getOpenAiClient,
}))
vi.mock('@/src/lib/ai/transcription', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/src/lib/ai/transcription')>()),
  transcribeAudio: mocks.transcribe,
}))
vi.mock('@/src/lib/whatsapp/media', () => ({
  readInboundMedia: mocks.readMedia,
}))
vi.mock('@/src/lib/whatsapp/realtime', () => ({
  publishWhatsAppEvent: vi.fn(async () => undefined),
}))
vi.mock('@/src/lib/whatsapp/transcription-queue', () => ({
  enqueueTranscription: mocks.enqueue,
}))
vi.mock('@/src/repositories/ai-settings.repository')
vi.mock('@/src/repositories/sd-settings.repository')
vi.mock('@/src/repositories/whatsapp-conversation.repository')
vi.mock('@/src/repositories/whatsapp-message.repository')
vi.mock('@/src/repositories/whatsapp-settings.repository')
vi.mock('@/src/services/ai-usage.service')
vi.mock('@/src/services/sd-whatsapp-inbound.service', () => ({
  SdWhatsappInboundService: { onMessageTranscribed: vi.fn() },
}))

import { publishWhatsAppEvent } from '@/src/lib/whatsapp/realtime'
import {
  AiUsageRepository,
  WorkspaceAiSettingsRepository,
} from '@/src/repositories/ai-settings.repository'
import { SdSettingsRepository } from '@/src/repositories/sd-settings.repository'
import { WhatsAppConversationRepository } from '@/src/repositories/whatsapp-conversation.repository'
import { WhatsAppMessageRepository } from '@/src/repositories/whatsapp-message.repository'
import { WhatsAppSettingsRepository } from '@/src/repositories/whatsapp-settings.repository'
import { AiUsageService } from '../ai-usage.service'
import { SdWhatsappInboundService } from '../sd-whatsapp-inbound.service'
import { WhatsAppTranscriptionService } from '../whatsapp-transcription.service'

const messageRepo = vi.mocked(WhatsAppMessageRepository)
const settingsRepo = vi.mocked(WhatsAppSettingsRepository)
const aiSettingsRepo = vi.mocked(WorkspaceAiSettingsRepository)
const usageRepo = vi.mocked(AiUsageRepository)
const aiUsage = vi.mocked(AiUsageService)

const OGG = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(32)])
let message: WhatsAppMessage

function given(overrides: Partial<WhatsAppMessage> = {}) {
  message = createFakeWhatsAppMessage({
    id: 'm1',
    workspaceId: 'ws1',
    conversationId: 'conv1',
    type: 'AUDIO',
    text: null,
    mediaUrl: 'https://cdn/whatsapp-media/ws1/a.bin',
    ...overrides,
  })
  messageRepo.findById.mockImplementation(async () => ok(message))
  messageRepo.update.mockImplementation(async (_id, data) => {
    message = { ...message, ...(data as Partial<WhatsAppMessage>) }
    return ok(message)
  })
}

const run = (options: { requested?: boolean; lastAttempt?: boolean } = {}) =>
  WhatsAppTranscriptionService.process('m1', {
    requested: false,
    lastAttempt: false,
    ...options,
  })

function numberOf(module: 'COMMUNICATION' | 'SERVICE_DESK') {
  vi.mocked(
    WhatsAppConversationRepository.findByIdWithConnection,
  ).mockResolvedValue(ok({ connection: { module } } as never))
}
function serviceDeskSwitch(whatsappAudioTranscription: boolean) {
  vi.mocked(SdSettingsRepository.getOrCreate).mockResolvedValue(
    ok({ whatsappAudioTranscription } as never),
  )
}
function aiSwitch(aiEnabled: boolean) {
  aiSettingsRepo.findByWorkspace.mockResolvedValue(
    ok(createFakeWorkspaceAiSettings({ workspaceId: 'ws1', aiEnabled })),
  )
}
function automatic(audioTranscriptionEnabled: boolean) {
  settingsRepo.findByWorkspace.mockResolvedValue(
    ok(createFakeWhatsAppSettings({ audioTranscriptionEnabled })),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  given()
  numberOf('COMMUNICATION')
  aiSwitch(true)
  settingsRepo.findByWorkspace.mockResolvedValue(ok(null))
  mocks.getOpenAiClient.mockReturnValue({ audio: {} })
  mocks.readMedia.mockResolvedValue(OGG)
  mocks.enqueue.mockResolvedValue(true)
  mocks.transcribe.mockResolvedValue({ text: 'Bom dia', durationSeconds: 120 })
  aiUsage.prepare.mockResolvedValue(ok({ costMargin: 2 } as never))
  usageRepo.record.mockResolvedValue(ok({} as never))
})

describe('WhatsAppTranscriptionService.process()', () => {
  it('saves the text, shows it live and records the cost by the minute', async () => {
    expect(expectOk(await run())).toEqual({ status: 'done', characters: 7 })

    expect(message).toMatchObject({
      transcript: 'Bom dia',
      transcriptStatus: 'DONE',
    })
    expect(
      vi
        .mocked(publishWhatsAppEvent)
        .mock.calls.map(([, event]) =>
          'message' in event ? event.message.transcriptStatus : null,
        ),
    ).toEqual(['PENDING', 'DONE'])
    expect(usageRepo.record).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws1',
        feature: 'WHATSAPP_TRANSCRIPTION',
        module: 'COMMUNICATION',
        costUsd: 0.018,
      }),
    )
  })

  it('names the file by its content: a voice note stored as .bin is Ogg', async () => {
    await run()
    expect(mocks.transcribe).toHaveBeenCalledWith(
      expect.anything(),
      OGG,
      'audio.ogg',
    )
  })

  it('leaves the audio alone with the automatic switch off', async () => {
    automatic(false)
    expect(expectOk(await run())).toEqual({
      status: 'skipped',
      reason: 'transcription_disabled',
    })
    expect(messageRepo.update).not.toHaveBeenCalled()
    expect(mocks.transcribe).not.toHaveBeenCalled()
  })

  it('runs with the switch off when someone asked for it', async () => {
    automatic(false)
    expect(expectOk(await run({ requested: true })).status).toBe('done')
  })

  it.each([
    ['the AI is off', 'AI_DISABLED', () => aiSwitch(false)],
    [
      'there is no OpenAI key',
      'AI_PROVIDER_UNAVAILABLE',
      () => mocks.getOpenAiClient.mockReturnValue(null),
    ],
    [
      'the quota is over',
      'AI_QUOTA_EXCEEDED',
      () => aiUsage.prepare.mockResolvedValue(err(aiQuotaExceeded(50, 50))),
    ],
  ])('does nothing on its own when %s', async (_name, reason, arrange) => {
    arrange()
    expect(expectOk(await run())).toEqual({ status: 'skipped', reason })
    expect(message.transcriptStatus).toBeNull()

    expect(expectOk(await run({ requested: true }))).toEqual({
      status: 'failed',
      reason,
    })
    expect(message.transcriptStatus).toBe('FAILED')
    expect(mocks.transcribe).not.toHaveBeenCalled()
  })

  it('never pays twice for the same audio', async () => {
    given({ transcriptStatus: 'DONE', transcript: 'Bom dia' })
    expect(expectOk(await run({ requested: true }))).toEqual({
      status: 'skipped',
      reason: 'already_done',
    })
  })

  it('ignores a missing, deleted or silent-by-type message', async () => {
    messageRepo.findById.mockResolvedValueOnce(ok(null))
    expect(expectOk(await run()).status).toBe('skipped')
    for (const overrides of [
      { deletedAt: new Date() },
      { mediaUrl: null },
      { type: 'VIDEO' as const },
    ]) {
      given(overrides)
      expect(expectOk(await run()).status).toBe('skipped')
    }
    expect(mocks.transcribe).not.toHaveBeenCalled()
  })

  it('asks for another attempt, and gives up on the last one', async () => {
    mocks.transcribe.mockRejectedValue(new Error('503 overloaded'))
    expect(expectOk(await run())).toEqual({
      status: 'retry',
      detail: '503 overloaded',
    })
    expect(message.transcriptStatus).toBe('PENDING')

    expect(expectOk(await run({ lastAttempt: true }))).toEqual({
      status: 'failed',
      reason: '503 overloaded',
    })
    expect(message.transcriptStatus).toBe('FAILED')
    expect(usageRepo.record).not.toHaveBeenCalled()
  })

  it('does not leave an audio "in progress" when the AI goes off midway', async () => {
    given({ transcriptStatus: 'PENDING' })
    aiSwitch(false)
    expect(expectOk(await run()).status).toBe('failed')
    expect(message.transcriptStatus).toBe('FAILED')
  })

  it('retries when the file is not there yet', async () => {
    mocks.readMedia.mockResolvedValue(null)
    expect(expectOk(await run())).toEqual({
      status: 'retry',
      detail: 'audio_unavailable',
    })
  })

  it('fails at once on a format the API refuses', async () => {
    mocks.readMedia.mockResolvedValue(Buffer.from('#!AMR\n0000'))
    expect(expectOk(await run())).toEqual({
      status: 'failed',
      reason: 'unsupported_format',
    })
    expect(mocks.transcribe).not.toHaveBeenCalled()
  })

  it('says so when nobody speaks', async () => {
    mocks.transcribe.mockResolvedValue(null)
    expect(expectOk(await run())).toEqual({ status: 'empty' })
    expect(message.transcriptStatus).toBe('EMPTY')
  })

  it('keeps the transcript when only the usage record fails', async () => {
    usageRepo.record.mockResolvedValue(err(databaseError('down')))
    expect(expectOk(await run()).status).toBe('done')
  })

  it('returns a database failure for the queue to retry', async () => {
    messageRepo.findById.mockResolvedValue(err(databaseError('down')))
    expectErr(await run(), 'DATABASE_ERROR')
    given()
    aiSettingsRepo.findByWorkspace.mockResolvedValue(err(databaseError('down')))
    expectErr(await run(), 'DATABASE_ERROR')
    settingsRepo.findByWorkspace.mockResolvedValue(err(databaseError('down')))
    expectErr(await run(), 'DATABASE_ERROR')
  })
})

describe('WhatsAppTranscriptionService.request()', () => {
  it('marks the audio as in progress and queues it', async () => {
    const dto = expectOk(await WhatsAppTranscriptionService.request(message))
    expect(dto.transcriptStatus).toBe('PENDING')
    expect(mocks.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'm1' }),
      { requested: true },
    )
  })

  it.each(['DONE', 'PENDING'] as const)(
    'returns a %s audio as it is',
    async (transcriptStatus) => {
      given({ transcriptStatus })
      expectOk(await WhatsAppTranscriptionService.request(message))
      expect(mocks.enqueue).not.toHaveBeenCalled()
    },
  )

  it('explains why it cannot run', async () => {
    aiSwitch(false)
    expectErr(
      await WhatsAppTranscriptionService.request(message),
      'AI_DISABLED',
    )
    given({ type: 'IMAGE' })
    expectErr(
      await WhatsAppTranscriptionService.request(message),
      'VALIDATION_ERROR',
    )
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })

  it('offers to try again when the queue is down', async () => {
    mocks.enqueue.mockResolvedValue(false)
    expect((await WhatsAppTranscriptionService.request(message)).ok).toBe(false)
    expect(message.transcriptStatus).toBe('FAILED')
  })
})

describe('WhatsAppTranscriptionService on a ServiceDesk number', () => {
  const toTicket = vi.mocked(SdWhatsappInboundService.onMessageTranscribed)

  beforeEach(() => {
    numberOf('SERVICE_DESK')
    serviceDeskSwitch(true)
  })

  it('sends the text to the ticket, not to the zap, and bills the module', async () => {
    expect(expectOk(await run())).toMatchObject({ status: 'done' })
    expect(toTicket.mock.calls.map(([m]) => m.transcriptStatus)).toEqual([
      'PENDING',
      'DONE',
    ])
    expect(publishWhatsAppEvent).not.toHaveBeenCalled()
    expect(usageRepo.record).toHaveBeenCalledWith(
      expect.objectContaining({ module: 'SERVICE_DESK' }),
    )
  })

  it('follows the ServiceDesk switch and ignores the one of the zap', async () => {
    automatic(false)
    expect(expectOk(await run())).toMatchObject({ status: 'done' })

    given()
    automatic(true)
    serviceDeskSwitch(false)
    expect(expectOk(await run())).toEqual({
      status: 'skipped',
      reason: 'transcription_disabled',
    })
  })

  it('shows a requested transcription as pending on the ticket', async () => {
    serviceDeskSwitch(false)
    const dto = expectOk(await WhatsAppTranscriptionService.request(message))
    expect(dto.transcriptStatus).toBe('PENDING')
    expect(toTicket).toHaveBeenCalledTimes(1)
  })
})
