import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchBody, mockFetch } from '@/src/__tests__/component-utils'
import { SteelAiAgentOpener } from '../steel-ai-agent-opener'
import { conversation, renderSteelAi } from './steel-ai-test-utils'

const nav = vi.hoisted(() => ({ replace: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: nav.replace,
    refresh: vi.fn(),
  }),
  usePathname: () => '/acme/ai',
}))

describe('<SteelAiAgentOpener />', () => {
  beforeEach(() => {
    nav.replace.mockReset()
  })

  it('opens the conversation of the picked agent', async () => {
    const spy = mockFetch([
      {
        match: /\/ai\/conversations$/,
        method: 'POST',
        data: conversation({ id: 'c7', agentId: 'a1' }),
      },
    ])
    renderSteelAi(<SteelAiAgentOpener agentId='a1' />)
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
    renderSteelAi(<SteelAiAgentOpener agentId={null} />)
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/acme/ai/c8'))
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
    renderSteelAi(<SteelAiAgentOpener agentId={null} />)
    expect(
      await screen.findByText('Os agentes estão pausados neste workspace.'),
    ).toBeTruthy()
  })
})
