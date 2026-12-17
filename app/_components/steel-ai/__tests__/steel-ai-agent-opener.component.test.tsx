import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockFetch, fetchBody } from '@/src/__tests__/component-utils'
import { SteelAiAgentOpener } from '../steel-ai-agent-opener'
import { conversation, renderSteelAi } from './steel-ai-test-utils'

const nav = vi.hoisted(() => ({
  search: '',
  replace: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: nav.replace,
    refresh: vi.fn(),
  }),
  usePathname: () => '/acme/ai',
  useSearchParams: () => new URLSearchParams(nav.search),
}))

vi.mock('../steel-ai-welcome', () => ({
  SteelAiWelcome: () => <div>welcome</div>,
}))

describe('<SteelAiAgentOpener />', () => {
  beforeEach(() => {
    nav.replace.mockReset()
    nav.search = ''
  })

  it('opens the conversation of the picked agent', async () => {
    nav.search = 'agent=a1'
    const spy = mockFetch([
      {
        match: /\/ai\/conversations$/,
        method: 'POST',
        data: conversation({ id: 'c7', agentId: 'a1' }),
      },
    ])
    renderSteelAi(<SteelAiAgentOpener />)
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/acme/ai/c7'))
    expect(fetchBody(spy, /\/ai\/conversations$/)).toEqual({ agentId: 'a1' })
  })

  it('opens the Steel AI conversation when no agent is picked', async () => {
    mockFetch([
      {
        match: /\/ai\/conversations$/,
        method: 'POST',
        data: conversation({ id: 'c8' }),
      },
    ])
    renderSteelAi(<SteelAiAgentOpener />)
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/acme/ai/c8'))
  })

  it('keeps the welcome composer for a prefilled prompt', () => {
    nav.search = 'prompt=oi'
    renderSteelAi(<SteelAiAgentOpener />)
    expect(screen.getByText('welcome')).toBeTruthy()
    expect(nav.replace).not.toHaveBeenCalled()
  })

  it('explains when the agent cannot be opened', async () => {
    mockFetch([
      {
        match: /\/ai\/conversations$/,
        method: 'POST',
        status: 409,
        error: 'Os agentes estão pausados neste workspace.',
      },
    ])
    renderSteelAi(<SteelAiAgentOpener />)
    expect(
      await screen.findByText('Os agentes estão pausados neste workspace.'),
    ).toBeTruthy()
  })
})
