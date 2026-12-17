import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AGENT_AVATAR_DONE_MS } from '@/src/lib/steel-agents/avatar-state'
import { useAgentAvatarState } from '../use-agent-avatar-state'

const calm = {
  isStreaming: false,
  toolCalls: [],
  pendingActions: [],
  blocked: false,
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('useAgentAvatarState', () => {
  it('starts idle', () => {
    const { result } = renderHook(() => useAgentAvatarState(calm))
    expect(result.current).toBe('idle')
  })

  it('goes thinking, then done, then back to idle after a few seconds', () => {
    const { result, rerender } = renderHook(
      (props) => useAgentAvatarState(props),
      { initialProps: calm },
    )
    rerender({ ...calm, isStreaming: true })
    expect(result.current).toBe('thinking')
    rerender(calm)
    expect(result.current).toBe('done')
    act(() => {
      vi.advanceTimersByTime(AGENT_AVATAR_DONE_MS + 1)
    })
    expect(result.current).toBe('idle')
  })

  it('does not celebrate a reply that ended blocked', () => {
    const { result, rerender } = renderHook(
      (props) => useAgentAvatarState(props),
      { initialProps: calm },
    )
    rerender({ ...calm, isStreaming: true })
    rerender({ ...calm, blocked: true })
    expect(result.current).toBe('blocked')
    rerender(calm)
    expect(result.current).toBe('idle')
  })

  it('cancels done when a new reply starts', () => {
    const { result, rerender } = renderHook(
      (props) => useAgentAvatarState(props),
      { initialProps: calm },
    )
    rerender({ ...calm, isStreaming: true })
    rerender(calm)
    rerender({
      ...calm,
      isStreaming: true,
      toolCalls: [{ status: 'running' }] as never[],
    })
    expect(result.current).toBe('working')
  })
})
