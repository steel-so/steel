import { describe, expect, it } from 'vitest'
import {
  type AgentActivity,
  resolveAgentAvatarState,
} from '@/src/lib/steel-agents/avatar-state'

const calm: AgentActivity = {
  isStreaming: false,
  toolCalls: [],
  pendingActions: [],
  blocked: false,
  justFinished: false,
}

describe('resolveAgentAvatarState', () => {
  it('is idle with no activity', () => {
    expect(resolveAgentAvatarState(calm)).toBe('idle')
  })

  it('is thinking while the reply streams without a tool', () => {
    expect(resolveAgentAvatarState({ ...calm, isStreaming: true })).toBe(
      'thinking',
    )
  })

  it('is thinking when the tools of the reply are already done', () => {
    expect(
      resolveAgentAvatarState({
        ...calm,
        isStreaming: true,
        toolCalls: [{ status: 'done' }],
      }),
    ).toBe('thinking')
  })

  it('is working while a tool runs', () => {
    expect(
      resolveAgentAvatarState({
        ...calm,
        isStreaming: true,
        toolCalls: [{ status: 'done' }, { status: 'running' }],
      }),
    ).toBe('working')
  })

  it('is waiting when a confirmation is pending', () => {
    expect(
      resolveAgentAvatarState({
        ...calm,
        pendingActions: [{ status: 'EXECUTED' }, { status: 'PENDING' }],
      }),
    ).toBe('waiting')
  })

  it('is waiting when a tool call awaits confirmation', () => {
    expect(
      resolveAgentAvatarState({
        ...calm,
        isStreaming: true,
        toolCalls: [{ status: 'pending_confirmation' }],
      }),
    ).toBe('waiting')
  })

  it('ignores decided or expired confirmations', () => {
    expect(
      resolveAgentAvatarState({
        ...calm,
        pendingActions: [
          { status: 'EXECUTED' },
          { status: 'CANCELED' },
          { status: 'EXPIRED' },
          { status: 'FAILED' },
        ],
      }),
    ).toBe('idle')
  })

  it('is blocked on error or block, over everything else', () => {
    expect(
      resolveAgentAvatarState({
        ...calm,
        blocked: true,
        isStreaming: true,
        justFinished: true,
        pendingActions: [{ status: 'PENDING' }],
      }),
    ).toBe('blocked')
  })

  it('is done right after a reply finished', () => {
    expect(resolveAgentAvatarState({ ...calm, justFinished: true })).toBe(
      'done',
    )
  })

  it('streaming wins over done', () => {
    expect(
      resolveAgentAvatarState({
        ...calm,
        isStreaming: true,
        justFinished: true,
      }),
    ).toBe('thinking')
  })
})
