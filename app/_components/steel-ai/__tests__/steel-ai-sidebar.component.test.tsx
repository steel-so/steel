import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import { SteelAiSidebar } from '../steel-ai-sidebar'
import { conversation, renderSteelAi } from './steel-ai-test-utils'

const nav = vi.hoisted(() => ({
  pathname: '/acme/ai',
  agent: null as string | null,
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => nav.pathname,
  useSearchParams: () =>
    new URLSearchParams(nav.agent ? `agent=${nav.agent}` : ''),
}))

const base = { mode: 'CHAT', enabled: true, avatarConfig: null }
const SYSTEM = { ...base, id: 'sys', name: 'Steel AI', isSystem: true }
const AGENT = { ...base, id: 'a1', name: 'Atendente', isSystem: false }

function setup() {
  return mockFetch([
    { match: /\/agents\/usage$/, data: [] },
    {
      match: /\/workspaces\/ws_1\/agents\?includeSystem=true$/,
      data: [SYSTEM, AGENT],
    },
    {
      match: /\/ai\/conversations\/c9$/,
      data: conversation({ id: 'c9', agentId: 'a1' }),
    },
    { match: /\/ai\/conversations(\?|$)/, data: [] },
  ])
}

const current = (name: string) =>
  screen.getByRole('link', { name }).getAttribute('aria-current')

describe('<SteelAiSidebar />', () => {
  it('lists only agents: no Recentes and no Novo chat', async () => {
    nav.pathname = '/acme/ai'
    nav.agent = null
    const spy = setup()
    renderSteelAi(<SteelAiSidebar />)
    expect(await screen.findByRole('link', { name: 'Steel AI' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Atendente' })).toBeTruthy()
    expect(screen.queryByText('Recentes')).toBeNull()
    expect(screen.queryByText('Novo chat')).toBeNull()
    expect(
      spy.mock.calls.some(([url]) => String(url).includes('/ai/conversations')),
    ).toBe(false)
  })

  it('follows ?agent= on the opening screen', async () => {
    nav.pathname = '/acme/ai'
    nav.agent = 'a1'
    setup()
    renderSteelAi(<SteelAiSidebar />)
    await screen.findByRole('link', { name: 'Atendente' })
    expect(current('Atendente')).toBe('true')
    expect(current('Steel AI')).toBeNull()
  })

  it('follows the agent of the open conversation', async () => {
    nav.pathname = '/acme/ai/c9'
    nav.agent = null
    setup()
    renderSteelAi(<SteelAiSidebar />)
    await screen.findByRole('link', { name: 'Atendente' })
    await vi.waitFor(() => expect(current('Atendente')).toBe('true'))
  })

  it('marks the Steel AI system agent when none is picked', async () => {
    nav.pathname = '/acme/ai'
    nav.agent = null
    setup()
    renderSteelAi(<SteelAiSidebar />)
    await screen.findByRole('link', { name: 'Steel AI' })
    expect(current('Steel AI')).toBe('true')
  })
})
