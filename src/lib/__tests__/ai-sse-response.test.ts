import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { steelAiSseResponse } from '@/src/lib/ai/sse'
import type { SteelAiStreamEvent } from '@/types/steel-ai'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('steelAiSseResponse()', () => {
  it('should send a sign of life while nothing else is sent', async () => {
    let finish = () => {}
    const waiting = new Promise<void>((resolve) => {
      finish = resolve
    })
    const response = steelAiSseResponse(
      (async function* (): AsyncGenerator<SteelAiStreamEvent> {
        await waiting
        yield { type: 'text.delta', delta: 'oi' }
      })(),
    )
    await vi.advanceTimersByTimeAsync(31_000)
    finish()

    const body = await response.text()
    expect(body).toBe(
      ': ping\n\n: ping\n\nevent: text.delta\ndata: {"type":"text.delta","delta":"oi"}\n\n',
    )
    expect(vi.getTimerCount()).toBe(0)
  })
})
