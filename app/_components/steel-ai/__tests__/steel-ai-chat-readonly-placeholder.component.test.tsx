import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import type { SteelAgentDTO } from '@/types/steel-agent'
import { SteelAiChat } from '../steel-ai-chat'
import { capabilities, conversation, renderSteelAi } from './steel-ai-test-utils'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/ai/c1',
}))

const agent = (over: Partial<SteelAgentDTO>) =>
  ({
    id: 'ag1',
    name: 'Atendimento',
    description: null,
    instructions: 'x',
    mode: 'CHAT',
    enabled: true,
    isSystem: false,
    modelKey: null,
    avatarConfig: null,
    updatedAt: '2026-12-17T00:00:00.000Z',
    ...over,
  }) as unknown as SteelAgentDTO

function mockChat(
  conv: ReturnType<typeof conversation>,
  chatAgent: SteelAgentDTO,
) {
  mockFetch([
    { match: '/ai/capabilities', data: capabilities() },
    { match: /\/conversations\/c1\/messages$/, data: [] },
    { match: /\/conversations\/c1$/, data: conv },
    { match: /\/workspaces\/ws_1\/agents\/[^/]+$/, data: chatAgent },
    { match: /\/workspaces\/ws_1\/agents/, data: [] },
  ])
}

describe('archived conversation', () => {
  it('tells the user it is read-only', async () => {
    mockChat(
      conversation({
        agentId: 'ag1',
        archivedAt: '2026-12-01T00:00:00.000Z',
      }),
      agent({}),
    )
    renderSteelAi(<SteelAiChat conversationId='c1' />)
    expect(
      await screen.findByText(
        'Esta conversa é histórico e está somente leitura.',
      ),
    ).toBeTruthy()
  })

  it('shows no read-only notice on a live conversation', async () => {
    mockChat(conversation({ agentId: 'ag1' }), agent({}))
    renderSteelAi(<SteelAiChat conversationId='c1' />)
    await screen.findByPlaceholderText('Responda a Atendimento…')
    expect(screen.queryByText(/somente leitura/)).toBeNull()
  })
})

describe('composer placeholder', () => {
  it('uses the name of a custom agent', async () => {
    mockChat(conversation({ agentId: 'ag1' }), agent({}))
    renderSteelAi(<SteelAiChat conversationId='c1' />)
    expect(
      await screen.findByPlaceholderText('Responda a Atendimento…'),
    ).toBeTruthy()
  })

  it('keeps Steel AI for the system agent', async () => {
    mockChat(
      conversation({ agentId: 'sys' }),
      agent({ id: 'sys', name: 'Steel AI', isSystem: true }),
    )
    renderSteelAi(<SteelAiChat conversationId='c1' />)
    expect(
      await screen.findByPlaceholderText('Responda ao Steel AI…'),
    ).toBeTruthy()
  })
})
