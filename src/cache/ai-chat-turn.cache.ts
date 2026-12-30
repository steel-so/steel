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
const MAX_WAIT_MS = 1_000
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

type Client = Awaited<ReturnType<typeof ensureRedisConnected>>

/** `otherwise` when Redis is down or slow: the client alone retries for seconds. */
async function attempt<T>(
  operation: string,
  conversationId: string,
  otherwise: T,
  run: (client: Client) => Promise<T>,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([
      ensureRedisConnected().then(run),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Redis took too long')),
          MAX_WAIT_MS,
        )
      }),
    ])
  } catch (cause) {
    logger.warn('steel_ai.turn_lock_failed', {
      component: 'AiChatTurnCache',
      operation,
      conversationId,
      message: cause instanceof Error ? cause.message : String(cause),
    })
    return otherwise
  } finally {
    clearTimeout(timer)
  }
}

export const AiChatTurnCache = {
  /** `false` when another turn of the conversation is still running. */
  claim(conversationId: string, turnId: string): Promise<boolean> {
    return attempt('claim', conversationId, true, async (client) => {
      const set = await client.set(key(conversationId), turnId, {
        expiration: { type: 'PX', value: CHAT_TURN_TTL_MS },
        condition: 'NX',
      })
      return set === 'OK'
    })
  },

  /** Keeps the turn alive; `false` once somebody asked it to stop. */
  renew(conversationId: string, turnId: string): Promise<boolean> {
    return attempt('renew', conversationId, true, async (client) => {
      const answer = await client.eval(RENEW, {
        keys: [key(conversationId)],
        arguments: [turnId, String(CHAT_TURN_TTL_MS), STOP + turnId],
      })
      return answer !== -1
    })
  },

  release(conversationId: string, turnId: string): Promise<void> {
    return attempt('release', conversationId, undefined, async (client) => {
      await client.eval(RELEASE, {
        keys: [key(conversationId)],
        arguments: [turnId, STOP + turnId],
      })
    })
  },

  /** Asks the running turn, if any, to stop. */
  requestStop(conversationId: string): Promise<void> {
    return attempt('stop', conversationId, undefined, async (client) => {
      const held = await client.get(key(conversationId))
      if (!held || held.startsWith(STOP)) return
      await client.set(key(conversationId), STOP + held, {
        expiration: 'KEEPTTL',
        condition: 'XX',
      })
    })
  },

  isRunning(conversationId: string): Promise<boolean> {
    return attempt(
      'read',
      conversationId,
      false,
      async (client) => (await client.exists(key(conversationId))) === 1,
    )
  },
}
