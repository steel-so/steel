import { createId } from '@paralleldrive/cuid2'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AiChatTurnCache,
  CHAT_TURN_TTL_MS,
} from '@/src/cache/ai-chat-turn.cache'
import * as redisModule from '@/src/lib/redis'
import { ensureRedisConnected, redis } from '@/src/lib/redis'
import {
  SteelAiChatTurn,
  stopSteelAiChatTurn,
} from '@/src/services/steel-ai-chat-turn'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('AiChatTurnCache', () => {
  it('should let one turn at a time answer in a conversation', async () => {
    const conversation = createId()
    expect(await AiChatTurnCache.claim(conversation, 'a')).toBe(true)
    expect(await AiChatTurnCache.claim(conversation, 'b')).toBe(false)

    await AiChatTurnCache.release(conversation, 'b')
    expect(await AiChatTurnCache.isRunning(conversation)).toBe(true)

    await AiChatTurnCache.release(conversation, 'a')
    expect(await AiChatTurnCache.claim(conversation, 'b')).toBe(true)
    await AiChatTurnCache.release(conversation, 'b')
  })

  it('should free the conversation of a server that died', async () => {
    const conversation = createId()
    await AiChatTurnCache.claim(conversation, 'a')
    await ensureRedisConnected()
    const ttl = await redis.pTTL(`ai:chat:turn:${conversation}`)
    expect(ttl).toBeGreaterThan(0)
    expect(ttl).toBeLessThanOrEqual(CHAT_TURN_TTL_MS)

    await redis.pExpire(`ai:chat:turn:${conversation}`, 1_000)
    expect(await AiChatTurnCache.renew(conversation, 'a')).toBe(true)
    expect(await redis.pTTL(`ai:chat:turn:${conversation}`)).toBeGreaterThan(
      1_000,
    )
    await AiChatTurnCache.release(conversation, 'a')
  })

  it('should tell the turn to stop and keep the lock until it ends', async () => {
    const conversation = createId()
    await AiChatTurnCache.claim(conversation, 'a')
    await AiChatTurnCache.requestStop(conversation)
    await AiChatTurnCache.requestStop(conversation)

    expect(await AiChatTurnCache.renew(conversation, 'a')).toBe(false)
    expect(await AiChatTurnCache.claim(conversation, 'b')).toBe(false)
    await AiChatTurnCache.release(conversation, 'a')
    expect(await AiChatTurnCache.isRunning(conversation)).toBe(false)
  })

  it('should keep the chat working without Redis', async () => {
    vi.spyOn(redisModule, 'ensureRedisConnected').mockRejectedValue(
      new Error('down'),
    )
    expect(await AiChatTurnCache.claim('c', 'a')).toBe(true)
    expect(await AiChatTurnCache.renew('c', 'a')).toBe(true)
    expect(await AiChatTurnCache.isRunning('c')).toBe(false)
    await AiChatTurnCache.requestStop('c')
    await AiChatTurnCache.release('c', 'a')
  })
})

describe('stopSteelAiChatTurn()', () => {
  it('should return only after the running answer ended', async () => {
    const conversation = createId()
    const turn = await SteelAiChatTurn.claim(conversation)
    if (!turn) throw new Error('not claimed')
    expect(await SteelAiChatTurn.claim(conversation)).toBeNull()

    const log: string[] = []
    const answering = (async () => {
      const events = turn.hold(
        (async function* () {
          while (!turn.signal.aborted) {
            yield 'delta'
            await new Promise((resolve) => setTimeout(resolve, 20))
          }
          await new Promise((resolve) => setTimeout(resolve, 200))
          log.push('last write')
        })(),
      )
      for await (const _ of events) {
        // drained
      }
    })()

    expect(await stopSteelAiChatTurn(conversation)).toBe(true)
    log.push('stop returned')
    await answering
    expect(log).toEqual(['last write', 'stop returned'])
    expect(await SteelAiChatTurn.claim(conversation)).not.toBeNull()
    await redis.del(`ai:chat:turn:${conversation}`)
  })

  it('should have nothing to wait for when no answer is running', async () => {
    expect(await stopSteelAiChatTurn(createId())).toBe(true)
  })
})
