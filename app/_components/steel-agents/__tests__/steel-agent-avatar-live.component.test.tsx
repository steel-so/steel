import { render, screen, waitFor } from '@testing-library/react'
import { getExample } from 'open-bot-avatar'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AgentAvatarLive } from '../steel-agent-avatar-live'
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

beforeEach(() => {
  vi.clearAllMocks()
})

describe('AgentAvatarLive', () => {
  it('renders the static avatar on the first render', () => {
    render(<AgentAvatarLive config={getExample('mug')} />)
    const wrapper = screen.getByTestId('agent-avatar-live')
    expect(wrapper.getAttribute('data-live')).toBe('false')
    expect(screen.getByTestId('agent-avatar').querySelector('svg')).not.toBeNull()
    expect(mountAvatar).not.toHaveBeenCalled()
  })

  it('mounts Fluffy with reduced motion following the system', async () => {
    render(
      <AgentAvatarLive
        config={getExample('mug')}
        color='#1fbf68'
        state='thinking'
        label='Avatar de teste'
      />,
    )
    await waitFor(() => expect(mountAvatar).toHaveBeenCalledTimes(1))
    const [host, options] = mountAvatar.mock.calls[0]
    // The lib itself sets role=img and aria-label from `label` on the host
    // (mount.ts); the static fallback carries the same name before that.
    expect(screen.getByTestId('agent-avatar').getAttribute('aria-label')).toBe(
      'Avatar de teste',
    )
    expect(host).toBe(screen.getByTestId('agent-avatar-host'))
    expect(options).toMatchObject({
      color: '#1fbf68',
      state: 'thinking',
      material: fluffy,
      still: false,
      reducedMotion: 'system',
      label: 'Avatar de teste',
    })
    await waitFor(() =>
      expect(
        screen.getByTestId('agent-avatar-live').getAttribute('data-live'),
      ).toBe('true'),
    )
    expect(screen.queryByTestId('agent-avatar')).toBeNull()
  })

  it('updates without remounting when props change', async () => {
    const { rerender } = render(
      <AgentAvatarLive config={getExample('mug')} state='idle' />,
    )
    await waitFor(() => expect(mountAvatar).toHaveBeenCalledTimes(1))
    rerender(<AgentAvatarLive config={getExample('mug')} state='working' />)
    await waitFor(() =>
      expect(update).toHaveBeenLastCalledWith(
        expect.objectContaining({ state: 'working' }),
      ),
    )
    expect(mountAvatar).toHaveBeenCalledTimes(1)
    expect(destroy).not.toHaveBeenCalled()
  })

  it('can ask for a still frame and the flat material', async () => {
    render(<AgentAvatarLive still material='flat' />)
    await waitFor(() => expect(mountAvatar).toHaveBeenCalledTimes(1))
    expect(mountAvatar.mock.calls[0][1]).toMatchObject({
      still: true,
      material: 'flat',
    })
  })

  it('destroys the avatar on unmount', async () => {
    const { unmount } = render(<AgentAvatarLive />)
    await waitFor(() => expect(mountAvatar).toHaveBeenCalledTimes(1))
    unmount()
    expect(destroy).toHaveBeenCalledTimes(1)
  })

  it('does not mount when unmounted before the lib loads', async () => {
    const { unmount } = render(<AgentAvatarLive />)
    unmount()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mountAvatar).not.toHaveBeenCalled()
  })

  it('keeps the static avatar when mounting fails', async () => {
    mountAvatar.mockImplementationOnce(() => {
      throw new Error('no canvas')
    })
    render(<AgentAvatarLive />)
    await waitFor(() => expect(mountAvatar).toHaveBeenCalledTimes(1))
    expect(
      screen.getByTestId('agent-avatar-live').getAttribute('data-live'),
    ).toBe('false')
    expect(screen.getByTestId('agent-avatar')).toBeTruthy()
  })
})

describe('SteelAgentAvatarView live modes', () => {
  it('stays static by default (lists never mount the lib)', async () => {
    render(<SteelAgentAvatarView avatarConfig={{ color: 'blue' }} />)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.getByTestId('agent-avatar')).toBeTruthy()
    expect(mountAvatar).not.toHaveBeenCalled()
  })

  it('mounts a still Fluffy frame for lists', async () => {
    render(<SteelAgentAvatarView avatarConfig={null} live still />)
    await waitFor(() => expect(mountAvatar).toHaveBeenCalledTimes(1))
    expect(mountAvatar.mock.calls[0][1]).toMatchObject({
      still: true,
      material: fluffy,
    })
  })

  it('passes the state to the animated avatar', async () => {
    render(<SteelAgentAvatarView avatarConfig={null} live state='waiting' />)
    await waitFor(() => expect(mountAvatar).toHaveBeenCalledTimes(1))
    expect(mountAvatar.mock.calls[0][1]).toMatchObject({
      state: 'waiting',
      still: false,
    })
  })
})
