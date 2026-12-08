import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { appError } from '@/src/errors/app-error'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/lib/site-ai/fidelity/capture/request', () => ({
  requestCapture: vi.fn(),
  awaitCapture: vi.fn(),
}))

import {
  QUEUE_CAPTURE_WAIT_MS,
  queueCapturePort,
} from '@/src/lib/site-ai/fidelity/capture/queue-port'
import {
  awaitCapture,
  requestCapture,
} from '@/src/lib/site-ai/fidelity/capture/request'

describe('queueCapturePort', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns the enqueue error without waiting', async () => {
    vi.mocked(requestCapture).mockResolvedValue(
      err(appError('RATE_LIMITED', 'slow down')) as never,
    )
    expectErr(
      await queueCapturePort('w1').capture('https://x.com'),
      'RATE_LIMITED',
    )
    expect(awaitCapture).not.toHaveBeenCalled()
  })

  it('waits for the queued capture result', async () => {
    const capture = { desktop: {}, mobile: {} }
    vi.mocked(requestCapture).mockResolvedValue(
      ok({ requestId: 'r1' }) as never,
    )
    vi.mocked(awaitCapture).mockResolvedValue(ok(capture) as never)
    expect(
      expectOk(await queueCapturePort('w1').capture('https://x.com')),
    ).toBe(capture)
    expect(requestCapture).toHaveBeenCalledWith('w1', 'https://x.com')
    expect(awaitCapture).toHaveBeenCalledWith('r1', QUEUE_CAPTURE_WAIT_MS)
  })
})
