import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import type { SteelAgentDTO } from '@/types/steel-agent'
import { chatAgentsOf, SteelAiAgentsNav } from '../steel-ai-agents-nav'
import { conversationIdFromPath } from '../steel-ai-sidebar'
import { renderSteelAi } from './steel-ai-test-utils'

vi.mock('next/navigation', () => ({ usePathname: () => '/acme/ai' }))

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

const AGENTS = [
  agent({ id: 'sys', name: 'Steel AI', isSystem: true }),
  agent({ id: 'a2', name: 'Redator', mode: 'BOTH' }),
  agent({ id: 'a1', name: 'Atendente' }),
  agent({ id: 'a3', name: 'Rotina', mode: 'AUTONOMOUS' }),
  agent({ id: 'a4', name: 'Pausado', enabled: false }),
]

const USAGE = [{ agentId: 'a2', costUsd: 0.42, calls: 7 }]

describe('chatAgentsOf()', () => {
  it('keeps chat and both agents, paused ones too, system first then by name', () => {
    expect(chatAgentsOf(AGENTS).map((a) => a.id)).toEqual([
      'sys',
      'a1',
      'a4',
      'a2',
    ])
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
  it('links to each agent (Steel AI included) and marks the current one', async () => {
    mockFetch([
      { match: /\/workspaces\/ws_1\/agents\/usage$/, data: USAGE },
      {
        match: /\/workspaces\/ws_1\/agents\?includeSystem=true$/,
        data: AGENTS,
      },
    ])
    renderSteelAi(<SteelAiAgentsNav agentId='a1' />)

    const link = await screen.findByRole('link', { name: 'Atendente' })
    expect(link.getAttribute('href')).toBe('/acme/ai?agent=a1')
    expect(link.getAttribute('aria-current')).toBe('true')
    expect(
      screen.getByRole('link', { name: /^Redator/ }).getAttribute('href'),
    ).toBe('/acme/ai?agent=a2')
    // The Steel AI system agent is a regular row, not a special entry.
    expect(
      screen.getByRole('link', { name: 'Steel AI' }).getAttribute('href'),
    ).toBe('/acme/ai?agent=sys')
    expect(await screen.findByTitle('Gasto neste mês')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Rotina' })).toBeNull()
    // A paused agent can still be talked to: pausing only stops autonomous runs.
    expect(screen.getByRole('link', { name: 'Pausado' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Gerenciar agentes' })).toBeNull()
  })

  it('renders no list and no "Gerenciar agentes" link without chat agents', async () => {
    mockFetch([
      { match: /\/agents\/usage$/, data: [] },
      {
        match: /\/workspaces\/ws_1\/agents\?includeSystem=true$/,
        data: [agent({ mode: 'AUTONOMOUS' })],
      },
    ])
    const { container } = renderSteelAi(<SteelAiAgentsNav agentId={null} />)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(container.querySelector('nav')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Gerenciar agentes' })).toBeNull()
  })

  it('opens a read-only history of old conversations per agent', async () => {
    const spy = mockFetch([
      { match: /\/agents\/usage$/, data: [] },
      {
        match: /\/workspaces\/ws_1\/agents\?includeSystem=true$/,
        data: AGENTS,
      },
      {
        match: /\/ai\/conversations\?/,
        data: [{ id: 'old1', title: 'Conversa antiga', updatedAt: '2026-01-02' }],
      },
    ])
    renderSteelAi(<SteelAiAgentsNav agentId='a1' />)
    fireEvent.click(
      await screen.findByRole('button', { name: 'Histórico de Atendente' }),
    )
    const old = await screen.findByRole('link', { name: /Conversa antiga/ })
    expect(old.getAttribute('href')).toBe('/acme/ai/old1')
    expect(
      spy.mock.calls.some(([url]) => String(url).includes('archived=true')),
    ).toBe(true)
  })

  it('warms the agent when the pointer reaches its link', async () => {
    const spy = mockFetch([
      { match: /\/workspaces\/ws_1\/agents\/usage$/, data: USAGE },
      { match: /\/workspaces\/ws_1\/agents\/a2$/, data: AGENTS[0] },
      {
        match: /\/workspaces\/ws_1\/agents\?includeSystem=true$/,
        data: AGENTS,
      },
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
