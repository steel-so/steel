import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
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
  it('is disabled without permission to edit the agent', async () => {
    setup(false, 'someone-else')
    const trigger = await screen.findByRole('button', {
      name: 'Modelo: GPT-4o mini',
    })
    await waitFor(() => expect(trigger.hasAttribute('disabled')).toBe(true))
  })

  it('is enabled for who manages agents', async () => {
    setup(true, null)
    const trigger = await screen.findByRole('button', {
      name: 'Modelo: GPT-4o mini',
    })
    await waitFor(() => expect(trigger.hasAttribute('disabled')).toBe(false))
  })
})
