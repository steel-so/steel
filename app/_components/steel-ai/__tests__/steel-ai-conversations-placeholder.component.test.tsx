import { QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import {
  createTestQueryClient,
  mockFetch,
} from '@/src/__tests__/component-utils'
import { useSteelAiConversations } from '@/src/hooks/use-steel-ai'
import { conversation } from './steel-ai-test-utils'

const DEFAULT_LIST = [conversation({ id: 'c1', title: 'Padrão' })]
const AGENT_LIST = [conversation({ id: 'c2', title: 'Do agente A' })]

function setup() {
  mockFetch([
    {
      match: /\/ai\/conversations/,
      handler: async (url) => {
        // Only the second page of a change is slow, so the placeholder shows.
        if (url.includes('q=slow') || url.includes('agentId=slow')) {
          await new Promise((resolve) => setTimeout(resolve, 50))
          return []
        }
        return url.includes('agentId=a1') ? AGENT_LIST : DEFAULT_LIST
      },
    },
  ])
}

function render(initial: { q: string; agentId: string | null }) {
  const client = createTestQueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return renderHook(
    (props: { q: string; agentId: string | null }) =>
      useSteelAiConversations('ws_1', props.q, props.agentId),
    { wrapper, initialProps: initial },
  )
}

describe('useSteelAiConversations() placeholder', () => {
  it('keeps the list while typing in the search of an agent', async () => {
    setup()
    const view = render({ q: '', agentId: 'a1' })
    await waitFor(() => expect(view.result.current.data).toEqual(AGENT_LIST))

    view.rerender({ q: 'slow', agentId: 'a1' })
    expect(view.result.current.isPlaceholderData).toBe(true)
    expect(view.result.current.data).toEqual(AGENT_LIST)
  })

  it('keeps the list while typing in the default conversations', async () => {
    setup()
    const view = render({ q: '', agentId: null })
    await waitFor(() => expect(view.result.current.data).toEqual(DEFAULT_LIST))

    view.rerender({ q: 'slow', agentId: null })
    expect(view.result.current.isPlaceholderData).toBe(true)
    expect(view.result.current.data).toEqual(DEFAULT_LIST)
  })

  it('does not show the previous agent list while another one loads', async () => {
    setup()
    const view = render({ q: '', agentId: 'a1' })
    await waitFor(() => expect(view.result.current.data).toEqual(AGENT_LIST))

    view.rerender({ q: '', agentId: 'slow' })
    expect(view.result.current.isPlaceholderData).toBe(false)
    expect(view.result.current.data).toBeUndefined()
  })
})
