import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const connect = vi.hoisted(() => vi.fn())
vi.mock('@/src/lib/redis', () => ({ ensureRedisConnected: connect }))
vi.mock('@/lib/axiom/logger', () => ({ logger: { warn: vi.fn() } }))

import { AiChatTurnCache } from '@/src/cache/ai-chat-turn.cache'

describe('AiChatTurnCache without Redis', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it.each([
    ['does not answer', () => new Promise(() => {})],
    ['refuses the connection', () => Promise.reject(new Error('refused'))],
  ])('should let the chat go on within a second when it %s', async (_, how) => {
    connect.mockImplementation(how)
    const answers = Promise.all([
      AiChatTurnCache.claim('c', 't'),
      AiChatTurnCache.renew('c', 't'),
      AiChatTurnCache.isRunning('c'),
      AiChatTurnCache.release('c', 't'),
    ])
    await vi.advanceTimersByTimeAsync(1_000)
    expect(await answers).toEqual([true, true, false, undefined])
    expect(vi.getTimerCount()).toBe(0)
  })
})
