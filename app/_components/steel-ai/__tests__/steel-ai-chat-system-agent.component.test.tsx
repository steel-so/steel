import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { fetchBody, mockFetch } from '@/src/__tests__/component-utils'
import type { SteelAgentDTO } from '@/types/steel-agent'
import { SteelAiChat } from '../steel-ai-chat'
import { steelAiStartersFor } from '../steel-ai-starters'
import { SteelAiSystemAgentSettings } from '../steel-ai-system-agent-settings'
import {
  capabilities,
  conversation,
  renderSteelAi,
  sseResponse,
} from './steel-ai-test-utils'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/ai/c1',
}))

const SYSTEM = {
  id: 'sys',
  name: 'Steel AI',
  description: null,
  instructions: 'Assistente padrão.',
  mode: 'CHAT',
  enabled: true,
  isSystem: true,
  modelKey: null,
  avatarConfig: null,
  updatedAt: '2026-12-17T00:00:00.000Z',
} as unknown as SteelAgentDTO

describe('empty conversation of an agent', () => {
  it('shows the starters and sends the picked one', async () => {
    const spy = mockFetch([
      { match: '/ai/capabilities', data: capabilities() },
      {
        method: 'POST',
        match: /\/conversations\/c1\/messages$/,
        handler: () => sseResponse([]),
      },
      { match: /\/conversations\/c1\/messages$/, data: [] },
      {
        match: /\/conversations\/c1$/,
        data: conversation({ agentId: 'sys' }),
      },
      { match: /\/workspaces\/ws_1\/agents\/sys$/, data: SYSTEM },
    ])
    renderSteelAi(<SteelAiChat conversationId='c1' />)

    expect(await screen.findByText('Sugestões')).toBeTruthy()
    const [starter] = steelAiStartersFor(capabilities().modules, true)
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(starter.label) }),
    )
    await waitFor(() =>
      expect(fetchBody(spy, /\/conversations\/c1\/messages$/)?.content).toBe(
        starter.prompt,
      ),
    )
  })
})

describe('mode selector in the system agent chat', () => {
  function openSystemChat(caps: ReturnType<typeof capabilities>) {
    mockFetch([
      { match: '/ai/capabilities', data: caps },
      { match: /\/conversations\/c1\/messages$/, data: [] },
      {
        match: /\/conversations\/c1$/,
        data: conversation({ agentId: 'sys' }),
      },
      { match: /\/workspaces\/ws_1\/agents\/sys$/, data: SYSTEM },
    ])
    renderSteelAi(<SteelAiChat conversationId='c1' />)
  }

  it('offers Ask, Build and Teste, with Build enabled by the workspace', async () => {
    openSystemChat(capabilities({ agentModeEnabled: true }))
    await screen.findByRole('group', { name: 'Modo do Steel AI' })
    // The capabilities arrive after the selector first renders and it may
    // re-mount, so look the group and button up again on every attempt.
    const modeButton = (name: string) =>
      within(screen.getByRole('group', { name: 'Modo do Steel AI' })).getByRole(
        'button',
        { name },
      ) as HTMLButtonElement
    await waitFor(() => expect(modeButton('Build').disabled).toBe(false))
    expect(modeButton('Ask')).toBeTruthy()
    expect(modeButton('Teste')).toBeTruthy()
  })

  it('keeps Build disabled when the workspace turned the agent mode off', async () => {
    openSystemChat(capabilities({ agentModeEnabled: false }))
    const group = await screen.findByRole('group', { name: 'Modo do Steel AI' })
    const build = within(group).getByRole('button', {
      name: 'Build',
    }) as HTMLButtonElement
    await screen.findByText('Sugestões')
    expect(build.disabled).toBe(true)
  })

  it('keeps Autopilot disabled while it is off in the workspace', async () => {
    openSystemChat(
      capabilities({ agentModeEnabled: true, autopilotEnabled: false }),
    )
    const group = await screen.findByRole('group', { name: 'Modo do Steel AI' })
    const autopilot = within(group).getByRole('button', {
      name: 'Autopilot',
    }) as HTMLButtonElement
    expect(autopilot.disabled).toBe(true)
  })
})

describe('<SteelAiSystemAgentSettings />', () => {
  it('saves only the avatar of the system agent', async () => {
    const spy = mockFetch([
      { match: '/ai/capabilities', data: capabilities() },
      {
        method: 'PATCH',
        match: /\/workspaces\/ws_1\/agents\/sys$/,
        data: { ...SYSTEM, version: null },
      },
      { match: /\/workspaces\/ws_1\/agents/, data: [] },
    ])
    renderSteelAi(
      <SteelAiSystemAgentSettings
        workspaceId='ws_1'
        slug='acme'
        agent={SYSTEM}
        userId='u1'
        canEdit
      />,
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Configurar o Steel AI' }),
    )
    expect(screen.queryByRole('button', { name: /^Modelo:/ })).toBeNull()
    const colorGroup = await screen.findByRole('group', { name: 'Cor' })
    const colors = within(colorGroup).getAllByRole('radio')
    fireEvent.click(colors[colors.length - 1])
    const visualForm = colorGroup.closest('form') as HTMLElement
    fireEvent.click(within(visualForm).getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(fetchBody(spy, /agents\/sys$/, 'PATCH')).toBeTruthy(),
    )
    const body = fetchBody(spy, /agents\/sys$/, 'PATCH')
    expect(Object.keys(body)).toEqual(['avatarConfig'])
  })
})

describe('chat gear panel', () => {
  const CUSTOM = {
    ...SYSTEM,
    id: 'ag1',
    name: 'Vendas',
    isSystem: false,
    canEdit: true,
    tools: [],
  } as unknown as SteelAgentDTO

  function open(agent: SteelAgentDTO) {
    mockFetch([
      { match: '/ai/capabilities', data: capabilities() },
      { match: /\/agents\/ag1$/, data: CUSTOM },
      { match: /\/agents\/catalog$/, data: { canManage: true, events: [] } },
      { match: /\/agents\/ag1\/runs/, data: [] },
      { match: /\/workspaces\/ws_1\/agents/, data: [] },
    ])
    renderSteelAi(
      <SteelAiSystemAgentSettings
        workspaceId='ws_1'
        slug='acme'
        agent={agent}
        userId='u1'
        canEdit
      />,
    )
    fireEvent.click(
      screen.getByRole('button', {
        name: agent.isSystem ? 'Configurar o Steel AI' : 'Configurar o agente',
      }),
    )
  }

  it('opens the full panel for a custom agent', async () => {
    open(CUSTOM)
    expect(await screen.findByRole('button', { name: /Instruções/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Memórias/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Habilidades/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Rotinas/ })).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Modo' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Nome' })).toBeTruthy()
  })

  it('opens by itself when the chat link asks for the panel', async () => {
    mockFetch([
      { match: '/ai/capabilities', data: capabilities() },
      { match: /\/workspaces\/ws_1\/agents/, data: [] },
    ])
    renderSteelAi(
      <SteelAiSystemAgentSettings
        workspaceId='ws_1'
        slug='acme'
        agent={SYSTEM}
        userId='u1'
        canEdit
        defaultOpen
      />,
    )
    expect(await screen.findByRole('button', { name: /Memórias/ })).toBeTruthy()
  })

  it('gives the system agent only visual, brain and memories', async () => {
    open(SYSTEM)
    expect(await screen.findByRole('button', { name: /Memórias/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Instruções/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Rotinas/ })).toBeNull()
    expect(screen.queryByRole('textbox', { name: 'Nome' })).toBeNull()
  })
})
