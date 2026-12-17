import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchBody, mockFetch } from '@/src/__tests__/component-utils'
import { SteelAiAgentOpener } from '../steel-ai-agent-opener'
import { requestSteelAiAgent } from '../steel-ai-open-intent'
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

  it('ignores a late answer for an agent that is no longer the last asked', async () => {
    let releaseA: (() => void) | undefined
    const gateA = new Promise<void>((resolve) => {
      releaseA = resolve
    })
    const spy = mockFetch([
      {
        match: /\/ai\/conversations$/,
        method: 'POST',
        handler: async (_url, init) => {
          const { agentId } = JSON.parse(String(init?.body))
          if (agentId === 'a1') {
            await gateA
            return conversation({ id: 'cA', agentId: 'a1' })
          }
          return conversation({ id: 'cB', agentId: 'a2' })
        },
      },
    ])
    const first = renderSteelAi(<SteelAiAgentOpener agentId='a1' />)
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1))

    // The user clicks another agent before the first one answers.
    requestSteelAiAgent('a2')
    releaseA?.()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(nav.replace).not.toHaveBeenCalled()
    first.unmount()

    renderSteelAi(<SteelAiAgentOpener agentId='a2' />)
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith('/acme/ai/cB'),
    )
    expect(nav.replace).toHaveBeenCalledTimes(1)
  })
})
