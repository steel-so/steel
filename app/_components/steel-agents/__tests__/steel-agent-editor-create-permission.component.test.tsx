import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import { renderSteelAi } from '../../steel-ai/__tests__/steel-ai-test-utils'
import { SteelAgentEditor } from '../steel-agent-editor'

function setup(catalog: { canManage: boolean; canCreate: boolean }) {
  mockFetch([
    {
      match: /\/workspaces\/ws_1\/agents\/catalog$/,
      data: { ...catalog, tools: [], events: [], agentModeEnabled: true },
    },
    { match: /\/ai-sets|\/eval/, data: [] },
    { match: /\/members/, data: [] },
  ])
  renderSteelAi(
    <SteelAgentEditor
      workspaceId='ws_1'
      currentUserId='u1'
      onSaved={() => undefined}
    />,
  )
}

describe('<SteelAgentEditor /> new agent permission', () => {
  it('keeps the form read-only for canManage without canCreate', async () => {
    setup({ canManage: true, canCreate: false })
    // The form only renders after the catalog response arrived.
    const name = await screen.findByLabelText('Nome')
    await waitFor(() => expect((name as HTMLInputElement).disabled).toBe(true))
  })

  it('enables the form for who can create', async () => {
    setup({ canManage: false, canCreate: true })
    const name = await screen.findByLabelText('Nome')
    await waitFor(() => expect((name as HTMLInputElement).disabled).toBe(false))
  })
})
