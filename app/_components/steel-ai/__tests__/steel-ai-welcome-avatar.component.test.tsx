import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import { SteelAiWelcome } from '../steel-ai-welcome'
import { capabilities, renderSteelAi } from './steel-ai-test-utils'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/ai',
}))
vi.mock('@/app/_components/steel-agents/steel-agent-avatar-view', () => ({
  SteelAgentAvatarView: (props: {
    agentId?: string
    avatarConfig?: { color?: string } | null
    size?: number
    live?: boolean
    still?: boolean
    state?: string
  }) => (
    <span
      data-testid='avatar-view'
      data-agent-id={props.agentId}
      data-color={props.avatarConfig?.color}
      data-size={props.size}
      data-live={String(Boolean(props.live))}
      data-still={String(Boolean(props.still))}
      data-state={props.state}
    />
  ),
}))

describe('<SteelAiWelcome /> avatar', () => {
  it('shows the animated avatar of the chosen agent', async () => {
    mockFetch([
      { match: '/ai/capabilities', data: capabilities() },
      {
        match: /\/workspaces\/ws_1\/agents\/a9$/,
        data: {
          id: 'a9',
          name: 'Redator',
          mode: 'CHAT',
          enabled: true,
          isSystem: false,
          avatarConfig: { color: 'green' },
        },
      },
    ])
    renderSteelAi(<SteelAiWelcome search='agent=a9' />)
    const avatar = await screen.findByTestId('avatar-view')
    expect(avatar.getAttribute('data-agent-id')).toBe('a9')
    expect(avatar.getAttribute('data-color')).toBe('green')
    expect(avatar.getAttribute('data-live')).toBe('true')
    expect(avatar.getAttribute('data-size')).toBe('56')
  })
})
