import type { Job } from 'bullmq'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { appError } from '@/src/errors/app-error'
import { err, ok } from '@/src/lib/result'

const { loggerMock } = vi.hoisted(() => ({
  loggerMock: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

vi.mock('@/lib/axiom/logger', () => ({ logger: loggerMock }))
vi.mock('@/lib/env/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/env/server')>()),
  BETTER_AUTH_SECRET: 'secret',
  BETTER_AUTH_URL: 'https://steel.example.com',
  STATUS_APP_PROBE_URL: undefined,
}))
vi.mock('@/src/lib/queue/connection', () => ({
  getQueueConnection: vi.fn(() => ({ conn: true })),
}))
vi.mock('@/src/lib/site-ai/fidelity/capture/capture-reference', () => ({
  captureReference: vi.fn(),
}))
vi.mock('@/src/lib/site-ai/fidelity/capture/store', () => ({
  saveCapture: vi.fn(),
}))
vi.mock('@/src/lib/site-ai/fidelity/refine/preview-token', () => ({
  resolveInternalPreview: vi.fn(),
}))

import {
  handleSiteReferenceCaptureJob,
  processSiteReferenceCapture,
} from '@/src/lib/queue/processors/site-reference-capture'
import { captureReference } from '@/src/lib/site-ai/fidelity/capture/capture-reference'
import { saveCapture } from '@/src/lib/site-ai/fidelity/capture/store'
import { resolveInternalPreview } from '@/src/lib/site-ai/fidelity/refine/preview-token'

const job = (name: string, id?: string): Job =>
  ({
    id,
    name,
    data: { workspaceId: 'w1', url: 'https://ref.com/a?x=1', requestId: 'r1' },
  }) as unknown as Job

const capture = {
  desktop: { strips: [1, 2] },
  mobile: { strips: [1] },
}

describe('site-reference-capture processor', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(resolveInternalPreview).mockReturnValue(null as never)
  })

  it('rejects unknown job names', async () => {
    await expect(handleSiteReferenceCaptureJob(job('x', 'j'))).rejects.toThrow(
      /Unknown site-reference-capture job: x \(id=j\)/,
    )
    await expect(handleSiteReferenceCaptureJob(job('x'))).rejects.toThrow(
      /id=unknown/,
    )
  })

  it('captures an external url and stores a success', async () => {
    vi.mocked(captureReference).mockResolvedValue(ok(capture) as never)
    const result = await processSiteReferenceCapture(job('capture'))
    expect(result).toEqual({ requestId: 'r1', ok: true })
    expect(captureReference).toHaveBeenCalledWith('https://ref.com/a?x=1')
    expect(saveCapture).toHaveBeenCalledWith(
      { conn: true },
      'r1',
      expect.objectContaining({ ok: true }),
    )
    expect(loggerMock.info).toHaveBeenCalledWith(
      'queue.site_reference_capture.done',
      expect.objectContaining({ desktopStrips: 2, mobileStrips: 1 }),
    )
  })

  it('stores and logs a failure', async () => {
    vi.mocked(captureReference).mockResolvedValue(
      err(appError('VALIDATION_ERROR', 'bad')) as never,
    )
    const result = await handleSiteReferenceCaptureJob(job('capture'))
    expect(result).toEqual({ requestId: 'r1', ok: false })
    expect(loggerMock.warn).toHaveBeenCalledWith(
      'queue.site_reference_capture.failed',
      expect.objectContaining({ code: 'VALIDATION_ERROR' }),
    )
  })

  it('opens signed previews through the internal origin and hides the url', async () => {
    vi.mocked(resolveInternalPreview).mockReturnValue({
      url: 'http://internal/site-preview/t/0',
      origin: 'http://internal',
    } as never)
    vi.mocked(captureReference).mockResolvedValue(ok(capture) as never)
    await handleSiteReferenceCaptureJob(job('capture'))
    expect(captureReference).toHaveBeenCalledWith(
      'http://internal/site-preview/t/0',
      { internalOrigin: 'http://internal' },
    )
    expect(loggerMock.info).toHaveBeenCalledWith(
      'queue.site_reference_capture.done',
      expect.objectContaining({ url: '[site-preview]' }),
    )
  })

  it('also hides the preview url on failure', async () => {
    vi.mocked(resolveInternalPreview).mockReturnValue({
      url: 'http://internal/x',
      origin: 'http://internal',
    } as never)
    vi.mocked(captureReference).mockResolvedValue(
      err(appError('VALIDATION_ERROR', 'bad')) as never,
    )
    await handleSiteReferenceCaptureJob(job('capture'))
    expect(loggerMock.warn).toHaveBeenCalledWith(
      'queue.site_reference_capture.failed',
      expect.objectContaining({ url: '[site-preview]' }),
    )
  })
})
