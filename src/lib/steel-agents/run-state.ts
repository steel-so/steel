import type { Prisma } from '@prisma/client'
import type { AiMessage, AiToolCall, AiUsageTokens } from '@/src/lib/ai/types'

/**
 * What a Steel Agent run saves to be resumed exactly, after an approval or
 * after its worker died (ADR 0096). Bump the version when an older release
 * could misread the new shape: it refuses a state newer than it knows.
 */
export const RUN_STATE_VERSION = 1

/** A run whose worker stopped renewing this is free to be recovered. */
export const RUN_LEASE_MS = 2 * 60_000
export const RUN_LEASE_RENEW_MS = 30_000
/** Runs of releases without a lease: old enough to be surely abandoned. */
export const RUN_WITHOUT_LEASE_MS = 60 * 60_000
/** A run that keeps killing its worker is given up. */
export const MAX_RUN_RECOVERIES = 3

export interface SteelAgentRunState {
  v?: number
  messages: AiMessage[]
  round: number
  /** Actions proposed in the round that paused the run. */
  pendingActionIds: string[]
  /** Waiting for human decisions; false = stopped in the middle of a pass. */
  paused: boolean
  /**
   * A write that started and whose result was not saved yet. Found on a
   * recovery, nobody knows whether it happened. A delegation keeps the child
   * run instead, which knows its own progress.
   */
  open: { toolCallId: string; toolName: string; childRunId?: string } | null
  /** Spent in this pass and not yet added to the run. */
  pass: { usage: AiUsageTokens; rounds: number; delegatedCost: number } | null
  recoveries: number
}

export function newRunState(messages: AiMessage[]): SteelAgentRunState {
  return {
    messages,
    round: 0,
    pendingActionIds: [],
    paused: false,
    open: null,
    pass: null,
    recoveries: 0,
  }
}

/** Null when a newer release wrote it. */
export function parseRunState(value: unknown): SteelAgentRunState | null {
  const state = (value ?? {}) as Partial<SteelAgentRunState>
  if (typeof state.v === 'number' && state.v > RUN_STATE_VERSION) return null
  return {
    messages: Array.isArray(state.messages) ? state.messages : [],
    round: typeof state.round === 'number' ? state.round : 0,
    pendingActionIds: Array.isArray(state.pendingActionIds)
      ? state.pendingActionIds
      : [],
    // Before the version existed, only a paused run had a state.
    paused: state.v === undefined ? true : state.paused === true,
    open: state.open ?? null,
    pass: state.pass ?? null,
    recoveries: typeof state.recoveries === 'number' ? state.recoveries : 0,
  }
}

/** Postgres refuses NUL and lone surrogates in JSON; tool output has both. */
export function serializeRunState(
  state: SteelAgentRunState,
): Prisma.InputJsonValue {
  return JSON.parse(
    JSON.stringify({ ...state, v: RUN_STATE_VERSION }, (_key, value) =>
      typeof value === 'string'
        ? value.replaceAll('\0', '').toWellFormed()
        : value,
    ),
  )
}

/** Calls of the last round the model has no answer for yet. */
export function unansweredCalls(messages: AiMessage[]): AiToolCall[] {
  const at = messages.findLastIndex((m) => m.role === 'assistant')
  const last = messages[at]
  if (last?.role !== 'assistant') return []
  const answered = new Set(
    messages
      .slice(at + 1)
      .map((m) => (m.role === 'tool' ? m.toolCallId : null)),
  )
  return (last.toolCalls ?? []).filter((call) => !answered.has(call.id))
}

export function lastAssistantText(messages: AiMessage[]): string {
  const last = messages.findLast((m) => m.role === 'assistant' && m.content)
  return last?.role === 'assistant' ? last.content : ''
}

export function isAbandoned(
  run: { leaseUntil: Date | null; updatedAt: Date },
  now: Date,
): boolean {
  return run.leaseUntil
    ? run.leaseUntil < now
    : run.updatedAt.getTime() < now.getTime() - RUN_WITHOUT_LEASE_MS
}
