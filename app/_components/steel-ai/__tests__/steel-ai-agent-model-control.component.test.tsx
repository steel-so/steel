import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { fetchBody, mockFetch } from '@/src/__tests__/component-utils'
import { SteelAiAgentModelControl } from '../steel-ai-agent-model-control'
import { capabilities, renderSteelAi, WS } from './steel-ai-test-utils'

function setup(canManage: boolean, createdById: string | null) {
  mockFetch([
    { match: /\/ai\/capabilities/, data: capabilities() },
    { match: /\/agents\/catalog/, data: { canManage, tools: [] } },
  ])
  // The provider of the test utils has no userId: the creator case is "not me".
  renderSteelAi(
    <SteelAiAgentModelControl
      workspaceId={WS}
      agentId='ag1'
      modelKey={null}
      createdById={createdById}
    />,
  )
}

describe('SteelAiAgentModelControl', () => {
  it('is read-only text, not openable, without permission to edit the agent', async () => {
    setup(false, 'someone-else')
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Modelo:/ })).toBeNull(),
    )
    expect(await screen.findByText('GPT-4o mini')).toBeTruthy()
  })

  it('is enabled for who manages agents', async () => {
    setup(true, null)
    const trigger = await screen.findByRole('button', {
      name: 'Modelo: GPT-4o mini',
    })
    await waitFor(() => expect(trigger.hasAttribute('disabled')).toBe(false))
  })

  it('saves the model and the cleared effort in one single update', async () => {
    const spy = mockFetch([
      { match: /\/ai\/capabilities/, data: capabilities() },
      { match: /\/agents\/catalog/, data: { canManage: true, tools: [] } },
      {
        method: 'PATCH',
        match: /\/workspaces\/ws_1\/agents\/ag1$/,
        data: { id: 'ag1' },
      },
    ])
    renderSteelAi(
      <SteelAiAgentModelControl
        workspaceId={WS}
        agentId='ag1'
        modelKey='anthropic:claude-sonnet-5'
        reasoningEffort='high'
        createdById={null}
      />,
    )
    const trigger = await screen.findByRole('button', {
      name: 'Modelo: Claude Sonnet 5',
    })
    await waitFor(() => expect(trigger.hasAttribute('disabled')).toBe(false))
    fireEvent.click(trigger)
    fireEvent.click(await screen.findByRole('button', { name: 'OpenAI' }))
    fireEvent.click(screen.getByRole('button', { name: /^GPT-4o mini/ }))

    await waitFor(() =>
      expect(fetchBody(spy, /agents\/ag1$/, 'PATCH')).toEqual({
        modelKey: null,
        reasoningEffort: null,
      }),
    )
    const patches = spy.mock.calls.filter(
      ([, init]) => (init?.method ?? 'GET').toUpperCase() === 'PATCH',
    )
    expect(patches).toHaveLength(1)
  })
})
