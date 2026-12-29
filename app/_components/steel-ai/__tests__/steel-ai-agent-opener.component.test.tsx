import { waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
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

  it('ignores a late answer for an agent no longer asked for', async () => {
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
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/acme/ai/cB'))
    expect(nav.replace).toHaveBeenCalledTimes(1)
  })
})
