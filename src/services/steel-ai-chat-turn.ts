import { createId } from '@paralleldrive/cuid2'
import { AiChatTurnCache } from '@/src/cache/ai-chat-turn.cache'

const RENEW_EVERY_MS = 1_000
const STOP_WAIT_MS = 10_000
const STOP_POLL_MS = 100

/** One answer being written: the only one of its conversation (ADR 0101). */
export class SteelAiChatTurn {
  private readonly stopper = new AbortController()
  private timer: NodeJS.Timeout | undefined

  private constructor(
    private readonly conversationId: string,
    private readonly id: string,
  ) {}

  /** `null` when the previous answer of the conversation is not over yet. */
  static async claim(conversationId: string): Promise<SteelAiChatTurn | null> {
    const id = createId()
    return (await AiChatTurnCache.claim(conversationId, id))
      ? new SteelAiChatTurn(conversationId, id)
      : null
  }

  /** Aborted once the person clicked stop. */
  get signal(): AbortSignal {
    return this.stopper.signal
  }

  /** Asks now instead of waiting for the next renewal. */
  async stopped(): Promise<boolean> {
    if (
      !this.signal.aborted &&
      !(await AiChatTurnCache.renew(this.conversationId, this.id))
    ) {
      this.stopper.abort()
    }
    return this.signal.aborted
  }

  async release(): Promise<void> {
    clearInterval(this.timer)
    await AiChatTurnCache.release(this.conversationId, this.id)
  }

  /** Holds the conversation while `events` is being produced. */
  async *hold<E>(events: AsyncIterable<E>): AsyncGenerator<E, void, undefined> {
    this.timer = setInterval(() => void this.stopped(), RENEW_EVERY_MS)
    try {
      yield* events
    } finally {
      await this.release()
    }
  }
}

/**
 * Stops the answer being written and waits for it to end, so nothing is
 * written after this returns `true`.
 */
export async function stopSteelAiChatTurn(
  conversationId: string,
): Promise<boolean> {
  await AiChatTurnCache.requestStop(conversationId)
  const deadline = Date.now() + STOP_WAIT_MS
  while (await AiChatTurnCache.isRunning(conversationId)) {
    if (Date.now() >= deadline) return false
    await new Promise((resolve) => setTimeout(resolve, STOP_POLL_MS))
  }
  return true
}
