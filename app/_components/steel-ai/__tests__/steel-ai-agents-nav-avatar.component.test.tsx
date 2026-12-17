import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import type { SteelAgentDTO } from '@/types/steel-agent'
import { SteelAiAgentsNav } from '../steel-ai-agents-nav'
import { renderSteelAi } from './steel-ai-test-utils'

vi.mock('next/navigation', () => ({ usePathname: () => '/acme/ai' }))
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
    description: null,
    mode: 'CHAT',
    enabled: true,
    isSystem: false,
    avatarConfig: { color: 'blue' },
    ...over,
  }) as unknown as SteelAgentDTO

describe('<SteelAiAgentsNav /> avatars', () => {
  it('shows an animated avatar per agent, keyed by the agent id', async () => {
    mockFetch([
      { match: /\/workspaces\/ws_1\/agents\/usage$/, data: [] },
      {
        match: /\/workspaces\/ws_1\/agents\?includeSystem=true$/,
        data: [
          agent({ id: 'a1', name: 'Atendente' }),
          agent({ id: 'a2', name: 'Redator', avatarConfig: { color: 'red' } }),
        ],
      },
    ])
    renderSteelAi(<SteelAiAgentsNav agentId='a1' />)
    const avatars = await screen.findAllByTestId('avatar-view')
    expect(avatars.map((el) => el.getAttribute('data-agent-id'))).toEqual([
      'a1',
      'a2',
    ])
    expect(avatars[1].getAttribute('data-color')).toBe('red')
    for (const el of avatars) {
      expect(el.getAttribute('data-live')).toBe('true')
      expect(el.getAttribute('data-still')).toBe('false')
      expect(el.getAttribute('data-size')).toBe('20')
    }
  })
})
