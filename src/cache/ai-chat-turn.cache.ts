import { logger } from '@/lib/axiom/logger'
import { ensureRedisConnected } from '@/src/lib/redis'

/**
 * Who is answering in a Steel AI conversation (ADR 0101). The key holds the
 * id of the running turn; asking it to stop changes the value, which any
 * replica of the app can do and the one answering sees at its next renewal.
 *
 * Redis down does not block the chat: the turn runs without the lock, and
 * "stop" has no effect on the server.
 */
export const CHAT_TURN_TTL_MS = 30_000
const STOP = 'stop:'

const key = (conversationId: string) => `ai:chat:turn:${conversationId}`

const RENEW = `if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('PEXPIRE', KEYS[1], ARGV[2])
end
if redis.call('GET', KEYS[1]) == ARGV[3] then return -1 end
return 0`

const RELEASE = `local held = redis.call('GET', KEYS[1])
if held == ARGV[1] or held == ARGV[2] then
  return redis.call('DEL', KEYS[1])
end
return 0`

function failed(operation: string, conversationId: string, cause: unknown) {
  logger.warn('steel_ai.turn_lock_failed', {
    component: 'AiChatTurnCache',
    operation,
    conversationId,
    message: cause instanceof Error ? cause.message : String(cause),
  })
}

export const AiChatTurnCache = {
  /** `false` when another turn of the conversation is still running. */
  async claim(conversationId: string, turnId: string): Promise<boolean> {
    try {
      const client = await ensureRedisConnected()
      const set = await client.set(key(conversationId), turnId, {
        expiration: { type: 'PX', value: CHAT_TURN_TTL_MS },
        condition: 'NX',
      })
      return set === 'OK'
    } catch (cause) {
      failed('claim', conversationId, cause)
      return true
    }
  },

  /** Keeps the turn alive; `false` once somebody asked it to stop. */
  async renew(conversationId: string, turnId: string): Promise<boolean> {
    try {
      const client = await ensureRedisConnected()
      const answer = await client.eval(RENEW, {
        keys: [key(conversationId)],
        arguments: [turnId, String(CHAT_TURN_TTL_MS), STOP + turnId],
      })
      return answer !== -1
    } catch (cause) {
      failed('renew', conversationId, cause)
      return true
    }
  },

  async release(conversationId: string, turnId: string): Promise<void> {
    try {
      const client = await ensureRedisConnected()
      await client.eval(RELEASE, {
        keys: [key(conversationId)],
        arguments: [turnId, STOP + turnId],
      })
    } catch (cause) {
      failed('release', conversationId, cause)
    }
  },

  /** Asks the running turn, if any, to stop. */
  async requestStop(conversationId: string): Promise<void> {
    try {
      const client = await ensureRedisConnected()
      const held = await client.get(key(conversationId))
      if (!held || held.startsWith(STOP)) return
      await client.set(key(conversationId), STOP + held, {
        expiration: 'KEEPTTL',
        condition: 'XX',
      })
    } catch (cause) {
      failed('stop', conversationId, cause)
    }
  },

  async isRunning(conversationId: string): Promise<boolean> {
    try {
      const client = await ensureRedisConnected()
      return (await client.exists(key(conversationId))) === 1
    } catch (cause) {
      failed('read', conversationId, cause)
      return false
    }
  },
}
