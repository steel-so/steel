import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAgentAvatarState } from '../agent-avatar-state-store'
import { SteelAgentAvatarView } from '../steel-agent-avatar-view'

const { update, destroy, mountAvatar, fluffy } = vi.hoisted(() => {
  const update = vi.fn()
  const destroy = vi.fn()
  return {
    update,
    destroy,
    mountAvatar: vi.fn(
      (_host: HTMLElement, _options: Record<string, unknown>) => ({
        update,
        destroy,
      }),
    ),
    fluffy: { id: 'fluffy-material' },
  }
})

vi.mock('open-bot-avatar/dom', () => ({ mountAvatar }))
vi.mock('open-bot-avatar/materials/fluffy', () => ({ fluffy }))

beforeEach(() => vi.clearAllMocks())
afterEach(() => {
  act(() => {
    setAgentAvatarState('a1', 'idle')
    setAgentAvatarState('a2', 'idle')
  })
})

function pair(firstId = 'a1', secondId = 'a1') {
  return (
    <>
      <SteelAgentAvatarView agentId={firstId} avatarConfig={null} live />
      <SteelAgentAvatarView agentId={secondId} avatarConfig={null} live />
    </>
  )
}

describe('shared avatar state', () => {
  it('starts idle and animated (not a still frame)', async () => {
    render(pair())
    await waitFor(() => expect(mountAvatar).toHaveBeenCalledTimes(2))
    for (const [, options] of mountAvatar.mock.calls) {
      expect(options).toMatchObject({ state: 'idle', still: false })
    }
  })

  it('shows the same state in two avatars of the same agent', async () => {
    render(pair())
    await waitFor(() => expect(mountAvatar).toHaveBeenCalledTimes(2))
    act(() => setAgentAvatarState('a1', 'thinking'))
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2))
    for (const [arg] of update.mock.calls) {
      expect(arg).toMatchObject({ state: 'thinking' })
    }
  })

  it('leaves the avatars of other agents alone', async () => {
    render(pair('a1', 'a2'))
    await waitFor(() => expect(mountAvatar).toHaveBeenCalledTimes(2))
    act(() => setAgentAvatarState('a1', 'working'))
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    expect(update.mock.calls[0][0]).toMatchObject({ state: 'working' })
    expect(mountAvatar).toHaveBeenCalledTimes(2)
  })

  it('goes back to idle when the state is cleared', async () => {
    render(pair())
    await waitFor(() => expect(mountAvatar).toHaveBeenCalledTimes(2))
    act(() => setAgentAvatarState('a1', 'waiting'))
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2))
    act(() => setAgentAvatarState('a1', 'idle'))
    await waitFor(() => expect(update).toHaveBeenCalledTimes(4))
    expect(update).toHaveBeenLastCalledWith(
      expect.objectContaining({ state: 'idle' }),
    )
  })

  it('lets an explicit state win over the shared one', async () => {
    render(
      <SteelAgentAvatarView
        agentId='a1'
        avatarConfig={null}
        live
        state='done'
      />,
    )
    await waitFor(() => expect(mountAvatar).toHaveBeenCalledTimes(1))
    act(() => setAgentAvatarState('a1', 'thinking'))
    expect(mountAvatar.mock.calls[0][1]).toMatchObject({ state: 'done' })
    expect(update).not.toHaveBeenCalled()
  })

  it('does not remount on state changes', async () => {
    render(pair())
    await waitFor(() => expect(mountAvatar).toHaveBeenCalledTimes(2))
    act(() => setAgentAvatarState('a1', 'thinking'))
    expect(mountAvatar).toHaveBeenCalledTimes(2)
    expect(destroy).not.toHaveBeenCalled()
  })
})

describe('reduced motion', () => {
  it('asks the lib to follow prefers-reduced-motion (static frame)', async () => {
    render(<SteelAgentAvatarView agentId='a1' avatarConfig={null} live />)
    await waitFor(() => expect(mountAvatar).toHaveBeenCalledTimes(1))
    expect(mountAvatar.mock.calls[0][1]).toMatchObject({
      reducedMotion: 'system',
    })
  })
})

describe('fallback', () => {
  it('keeps the static avatar when the lib cannot mount', async () => {
    mountAvatar.mockImplementationOnce(() => {
      throw new Error('no canvas')
    })
    render(<SteelAgentAvatarView agentId='a1' avatarConfig={null} live />)
    await waitFor(() => expect(mountAvatar).toHaveBeenCalledTimes(1))
    expect(
      screen.getByTestId('agent-avatar-live').getAttribute('data-live'),
    ).toBe('false')
    expect(screen.getByTestId('agent-avatar')).toBeTruthy()
  })
})
