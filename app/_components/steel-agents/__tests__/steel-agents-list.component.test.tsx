import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import type { SteelAgentDTO } from '@/types/steel-agent'
import { renderSteelAi } from '../../steel-ai/__tests__/steel-ai-test-utils'
import { SteelAgentsList } from '../steel-agents-list'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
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

function routes(
  catalog: { canManage: boolean; canCreate: boolean },
  agents: SteelAgentDTO[],
  agentsEnabled = true,
) {
  return mockFetch([
    { match: /\/ai-settings$/, data: { agentsEnabled } },
    {
      match: /\/workspaces\/ws_1\/agents\/catalog$/,
      data: { ...catalog, events: [] },
    },
    { match: /\/ai\/templates$/, data: { canUse: false, agents: [] } },
    { match: /\/ai\/capabilities/, data: { modelKey: null, models: [] } },
    { match: /\/workspaces\/ws_1\/agents$/, data: agents },
  ])
}

describe('<SteelAgentsList />', () => {
  it('asks for the management list without the Steel AI system agent', async () => {
    const spy = routes({ canManage: false, canCreate: false }, [agent({})])
    renderSteelAi(
      <SteelAgentsList workspaceId='ws_1' slug='acme' currentUserId='u1' />,
    )
    await screen.findByRole('link', { name: /Atendente/ })
    const urls = spy.mock.calls.map(([url]) => String(url))
    expect(urls.some((url) => /\/agents$/.test(url))).toBe(true)
    expect(urls.some((url) => url.includes('includeSystem'))).toBe(false)
  })

  it('lists chat and routine agents and opens each detail', async () => {
    routes({ canManage: false, canCreate: false }, [
      agent({}),
      agent({ id: 'a2', name: 'Rotina', mode: 'AUTONOMOUS' }),
    ])
    renderSteelAi(
      <SteelAgentsList workspaceId='ws_1' slug='acme' currentUserId='u1' />,
    )
    const chat = await screen.findByRole('link', { name: /Atendente/ })
    expect(chat.getAttribute('href')).toBe('/acme/ai?agent=a1&config=1')
    expect(
      screen.getByRole('link', { name: /Rotina/ }).getAttribute('href'),
    ).toBe('/acme/ai?agent=a2&config=1')
  })

  it('hides "Novo agente" from who cannot create agents', async () => {
    routes({ canManage: false, canCreate: false }, [])
    renderSteelAi(
      <SteelAgentsList workspaceId='ws_1' slug='acme' currentUserId='u1' />,
    )
    expect(await screen.findByText('Nenhum agente ainda')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Novo agente' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Governança' })).toBeNull()
  })

  it('opens the wizard from "Novo agente" for who can create', async () => {
    routes({ canManage: false, canCreate: true }, [])
    renderSteelAi(
      <SteelAgentsList workspaceId='ws_1' slug='acme' currentUserId='u1' />,
    )
    const routine = await screen.findByRole('button', {
      name: 'Agente de rotina',
    })
    expect(routine.getAttribute('href')).toBe('/acme/ai/agentes/novo')
    expect(screen.queryByRole('button', { name: 'Governança' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Novo agente' }))
    expect(await screen.findByText('Novo agente de conversa')).toBeTruthy()
  })

  it('hides create actions from who can only edit (canManage without canCreate)', async () => {
    routes({ canManage: true, canCreate: false }, [])
    renderSteelAi(
      <SteelAgentsList workspaceId='ws_1' slug='acme' currentUserId='u1' />,
    )
    // Governance renders only once the catalog response arrived.
    expect(await screen.findByRole('button', { name: 'Governança' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Novo agente' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Agente de rotina' })).toBeNull()
    expect(
      screen.getByText('Peça a um administrador para criar o primeiro agente.'),
    ).toBeTruthy()
  })

  it('shows governance to managers', async () => {
    routes({ canManage: true, canCreate: true }, [])
    renderSteelAi(
      <SteelAgentsList workspaceId='ws_1' slug='acme' currentUserId='u1' />,
    )
    expect(
      (await screen.findByRole('button', { name: 'Governança' })).getAttribute(
        'href',
      ),
    ).toBe('/acme/ai/agentes/governance')
  })

  it('warns that automatic runs are off when agents are disabled', async () => {
    routes({ canManage: false, canCreate: false }, [agent({})], false)
    renderSteelAi(
      <SteelAgentsList workspaceId='ws_1' slug='acme' currentUserId='u1' />,
    )
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe(
      'Execução automática desligada; o chat com o agente continua funcionando.',
    )
  })

  it('shows no warning while agents are enabled', async () => {
    routes({ canManage: false, canCreate: false }, [agent({})])
    renderSteelAi(
      <SteelAgentsList workspaceId='ws_1' slug='acme' currentUserId='u1' />,
    )
    await screen.findByRole('link', { name: /Atendente/ })
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
