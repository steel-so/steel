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

const AGENT = {
  id: 'a1',
  name: 'Atendente',
  mode: 'CHAT',
  enabled: true,
  avatarConfig: null,
}

function setup() {
  return mockFetch([
    { match: /\/agents\/usage$/, data: [] },
    { match: /\/workspaces\/ws_1\/agents$/, data: [AGENT] },
    {
      match: /\/ai\/conversations\/c9$/,
      data: conversation({ id: 'c9', agentId: 'a1' }),
    },
    {
      match: /\/ai\/conversations\?agentId=a1$/,
      data: [conversation({ id: 'c9', title: 'Dúvida do cliente' })],
    },
    { match: /\/ai\/conversations(\?|$)/, data: [] },
  ])
}

describe('<SteelAiSidebar />', () => {
  it('follows ?agent= on the new-chat screen', async () => {
    nav.pathname = '/acme/ai'
    nav.agent = 'a1'
    const spy = setup()
    renderSteelAi(<SteelAiSidebar />)
    expect(await screen.findByText('Dúvida do cliente')).toBeTruthy()
    expect(
      screen
        .getByRole('link', { name: 'Atendente' })
        .getAttribute('aria-current'),
    ).toBe('true')
    expect(
      spy.mock.calls.some(([url]) => String(url).includes('agentId=a1')),
    ).toBe(true)
  })

  it('follows the agent of the open conversation', async () => {
    nav.pathname = '/acme/ai/c9'
    nav.agent = null
    setup()
    renderSteelAi(<SteelAiSidebar />)
    expect(await screen.findByText('Dúvida do cliente')).toBeTruthy()
  })

  it('shows the default history without an agent', async () => {
    nav.pathname = '/acme/ai'
    nav.agent = null
    setup()
    renderSteelAi(<SteelAiSidebar />)
    expect(
      await screen.findByText('Suas conversas com o Steel AI aparecem aqui.'),
    ).toBeTruthy()
    expect(
      (await screen.findByRole('link', { name: 'Steel AI' })).getAttribute(
        'aria-current',
      ),
    ).toBe('true')
  })
})
