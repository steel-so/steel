import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import type { SteelAgentDTO } from '@/types/steel-agent'
import { renderSteelAi } from '../../steel-ai/__tests__/steel-ai-test-utils'
import { SteelAgentsList } from '../steel-agents-list'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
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

const agent = (over: Partial<SteelAgentDTO>) =>
  ({
    id: 'a1',
    name: 'Atendente',
    mode: 'CHAT',
    enabled: true,
    avatarConfig: { color: 'blue' },
    timezone: 'America/Sao_Paulo',
    owner: null,
    lastRun: null,
    ...over,
  }) as unknown as SteelAgentDTO

describe('<SteelAgentsList /> avatars', () => {
  it('shows an animated avatar for chat agents, not for routines', async () => {
    mockFetch([
      { match: /\/ai-settings$/, data: { agentsEnabled: true } },
      {
        match: /\/workspaces\/ws_1\/agents\/catalog$/,
        data: { canManage: false, canCreate: false, events: [] },
      },
      { match: /\/ai\/templates$/, data: { canUse: false, agents: [] } },
      { match: /\/ai\/capabilities/, data: { modelKey: null, models: [] } },
      {
        match: /\/workspaces\/ws_1\/agents$/,
        data: [
          agent({}),
          agent({ id: 'a2', name: 'Rotina', mode: 'AUTONOMOUS' }),
        ],
      },
    ])
    renderSteelAi(
      <SteelAgentsList workspaceId='ws_1' slug='acme' currentUserId='u1' />,
    )
    await screen.findByRole('link', { name: /Atendente/ })
    const avatars = screen.getAllByTestId('avatar-view')
    expect(avatars).toHaveLength(1)
    expect(avatars[0].getAttribute('data-agent-id')).toBe('a1')
    expect(avatars[0].getAttribute('data-live')).toBe('true')
    expect(avatars[0].getAttribute('data-still')).toBe('false')
    expect(avatars[0].getAttribute('data-size')).toBe('36')
  })
})
