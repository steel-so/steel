import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import type { SteelAgentDTO } from '@/types/steel-agent'
import { chatAgentsOf, SteelAiAgentsNav } from '../steel-ai-agents-nav'
import { conversationIdFromPath } from '../steel-ai-sidebar'
import { renderSteelAi } from './steel-ai-test-utils'

const agent = (over: Partial<SteelAgentDTO>) =>
  ({
    id: 'a1',
    name: 'Atendente',
    description: null,
    mode: 'CHAT',
    enabled: true,
    avatarConfig: { color: 'blue' },
    ...over,
  }) as unknown as SteelAgentDTO

const AGENTS = [
  agent({ id: 'a2', name: 'Redator', mode: 'BOTH' }),
  agent({ id: 'a1', name: 'Atendente' }),
  agent({ id: 'a3', name: 'Rotina', mode: 'AUTONOMOUS' }),
  agent({ id: 'a4', name: 'Pausado', enabled: false }),
]

const USAGE = [{ agentId: 'a2', costUsd: 0.42, calls: 7 }]

describe('chatAgentsOf()', () => {
  it('keeps active chat and both agents, sorted by name', () => {
    expect(chatAgentsOf(AGENTS).map((a) => a.id)).toEqual(['a1', 'a2'])
  })
})

describe('conversationIdFromPath()', () => {
  it('reads the conversation id and ignores the new-chat screen', () => {
    expect(conversationIdFromPath('/acme/ai/c1')).toBe('c1')
    expect(conversationIdFromPath('/acme/ai')).toBeNull()
  })

  it('does not take the agents routes for a conversation id', () => {
    expect(conversationIdFromPath('/acme/ai/agentes')).toBeNull()
    expect(conversationIdFromPath('/acme/ai/agentes/')).toBeNull()
    expect(conversationIdFromPath('/acme/ai/agentes/a1')).toBeNull()
  })
})

describe('<SteelAiAgentsNav />', () => {
  it('links to a new chat with each agent and marks the current one', async () => {
    mockFetch([
      { match: /\/workspaces\/ws_1\/agents\/usage$/, data: USAGE },
      { match: /\/workspaces\/ws_1\/agents$/, data: AGENTS },
    ])
    renderSteelAi(<SteelAiAgentsNav agentId='a1' />)

    const link = await screen.findByRole('link', { name: 'Atendente' })
    expect(link.getAttribute('href')).toBe('/acme/ai?agent=a1')
    expect(link.getAttribute('aria-current')).toBe('true')
    expect(
      screen.getByRole('link', { name: /^Redator/ }).getAttribute('href'),
    ).toBe('/acme/ai?agent=a2')
    expect(
      screen.getByRole('link', { name: 'Steel AI' }).getAttribute('href'),
    ).toBe('/acme/ai')
    expect(await screen.findByTitle('Gasto neste mês')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Rotina' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Pausado' })).toBeNull()
    expect(
      screen
        .getByRole('link', { name: 'Gerenciar agentes' })
        .getAttribute('href'),
    ).toBe('/acme/ai/agentes')
  })

  it('keeps only "Gerenciar agentes" without chat agents', async () => {
    mockFetch([
      { match: /\/agents\/usage$/, data: [] },
      {
        match: /\/workspaces\/ws_1\/agents$/,
        data: [agent({ mode: 'AUTONOMOUS' })],
      },
    ])
    const { container } = renderSteelAi(<SteelAiAgentsNav agentId={null} />)
    const manage = await screen.findByRole('link', {
      name: 'Gerenciar agentes',
    })
    expect(manage.getAttribute('href')).toBe('/acme/ai/agentes')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(container.querySelector('nav')).toBeNull()
  })

  it('warms the agent when the pointer reaches its link', async () => {
    const spy = mockFetch([
      { match: /\/workspaces\/ws_1\/agents\/usage$/, data: USAGE },
      { match: /\/workspaces\/ws_1\/agents\/a2$/, data: AGENTS[0] },
      { match: /\/workspaces\/ws_1\/agents$/, data: AGENTS },
    ])
    renderSteelAi(<SteelAiAgentsNav agentId={null} />)
    const link = await screen.findByRole('link', { name: /^Redator/ })
    const detailCalls = () =>
      spy.mock.calls.filter(([url]) => String(url).endsWith('/agents/a2'))
    expect(detailCalls()).toHaveLength(0)

    fireEvent.pointerEnter(link)
    await waitFor(() => expect(detailCalls()).toHaveLength(1))
  })
})
