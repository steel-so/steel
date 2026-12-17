import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import type { SteelAgentDTO } from '@/types/steel-agent'
import { SteelAiChat } from '../steel-ai-chat'
import {
  capabilities,
  conversation,
  renderSteelAi,
} from './steel-ai-test-utils'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/ai/c1',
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

describe('<SteelAiChat /> top bar avatar', () => {
  it('shows the animated avatar of the conversation agent', async () => {
    mockFetch([
      { match: '/ai/capabilities', data: capabilities() },
      { match: /\/conversations\/c1\/messages$/, data: [] },
      {
        match: /\/conversations\/c1$/,
        data: conversation({ agentId: 'a1' }),
      },
      {
        match: /\/workspaces\/ws_1\/agents\/a1$/,
        data: {
          id: 'a1',
          name: 'Atendente',
          description: null,
          mode: 'CHAT',
          enabled: true,
          isSystem: false,
          modelKey: null,
          avatarConfig: { color: 'blue' },
        } as unknown as SteelAgentDTO,
      },
    ])
    renderSteelAi(<SteelAiChat conversationId='c1' />)
    const avatar = await screen.findByTestId('avatar-view')
    expect(avatar.getAttribute('data-agent-id')).toBe('a1')
    expect(avatar.getAttribute('data-color')).toBe('blue')
    expect(avatar.getAttribute('data-live')).toBe('true')
    expect(avatar.getAttribute('data-size')).toBe('28')
    // The state comes from the shared store, not from a prop.
    expect(avatar.getAttribute('data-state')).toBeNull()
  })
})
