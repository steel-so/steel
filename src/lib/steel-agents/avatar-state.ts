/**
 * What the agent is doing, as one of the six states of the avatar lib.
 * Pure: the chat feeds it the signals it already has (stream, tool calls,
 * pending confirmations, errors); nothing here calls the API.
 */
export type AgentAvatarState =
  | 'idle'
  | 'thinking'
  | 'working'
  | 'waiting'
  | 'blocked'
  | 'done'

/** How long "done" stays on before the avatar goes back to idle. */
export const AGENT_AVATAR_DONE_MS = 4000

export interface AgentActivity {
  /** A reply is being sent/streamed (user message out, answer pending). */
  isStreaming: boolean
  /** Tool calls of the live reply. */
  toolCalls: { status: string }[]
  /** Pending confirmations of the live reply and of the last reply. */
  pendingActions: { status: string }[]
  /** Error or block: stream error, AI disabled, quota exhausted. */
  blocked: boolean
  /** A reply finished moments ago (see `useAgentAvatarState`). */
  justFinished: boolean
}

/**
 * Priority: blocked > waiting for the user > working (tool running) >
 * thinking (streaming) > done > idle.
 */
export function resolveAgentAvatarState(
  activity: AgentActivity,
): AgentAvatarState {
  if (activity.blocked) return 'blocked'
  const waitingForUser =
    activity.pendingActions.some((action) => action.status === 'PENDING') ||
    activity.toolCalls.some((call) => call.status === 'pending_confirmation')
  if (waitingForUser) return 'waiting'
  if (activity.isStreaming) {
    return activity.toolCalls.some((call) => call.status === 'running')
      ? 'working'
      : 'thinking'
  }
  if (activity.justFinished) return 'done'
  return 'idle'
}
