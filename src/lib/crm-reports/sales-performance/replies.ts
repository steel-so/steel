export type ThreadParty = 'LEAD' | 'AGENT'

export interface ThreadMessage {
  threadId: string
  from: ThreadParty
  at: Date
  /** The agent who wrote it; null for the lead or when unknown. */
  userId: string | null
  /** Sent by a bot: it never counts as the agent answering. */
  automated?: boolean
}

export interface ReplySample {
  threadId: string
  kind: 'LEAD_REPLY' | 'AGENT_REPLY'
  seconds: number
  userId: string | null
}

/** A silence longer than this is a new conversation, not a slow answer. */
export const MAX_REPLY_GAP_SECONDS = 7 * 24 * 60 * 60

/**
 * Turns each thread into reply times. The first message of a run waits for
 * the other side: a lead run is answered by the next human agent message
 * (credited to its author); an agent run (bots included) is answered by the
 * next lead message. Several messages in a row measure from the first of the
 * run.
 */
export function computeReplies(
  messages: readonly ThreadMessage[],
): ReplySample[] {
  const byThread = new Map<string, ThreadMessage[]>()
  for (const message of messages) {
    const list = byThread.get(message.threadId) ?? []
    list.push(message)
    byThread.set(message.threadId, list)
  }

  const samples: ReplySample[] = []
  for (const [threadId, thread] of byThread) {
    const ordered = [...thread].sort((a, b) => a.at.getTime() - b.at.getTime())
    let awaitingLead: Date | null = null
    let awaitingAgent: Date | null = null

    const emit = (
      kind: ReplySample['kind'],
      since: Date,
      at: Date,
      userId: string | null,
    ) => {
      const seconds = Math.round((at.getTime() - since.getTime()) / 1000)
      if (seconds >= 0 && seconds <= MAX_REPLY_GAP_SECONDS) {
        samples.push({ threadId, kind, seconds, userId })
      }
    }

    for (const message of ordered) {
      if (message.from === 'LEAD') {
        if (awaitingLead) emit('LEAD_REPLY', awaitingLead, message.at, null)
        awaitingLead = null
        awaitingAgent ??= message.at
      } else {
        if (awaitingAgent && !message.automated) {
          emit('AGENT_REPLY', awaitingAgent, message.at, message.userId)
          awaitingAgent = null
        }
        awaitingLead ??= message.at
      }
    }
  }
  return samples
}
