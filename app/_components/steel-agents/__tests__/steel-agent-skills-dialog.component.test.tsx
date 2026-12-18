import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { SteelAgentSkillsDialog } from '../steel-agent-skills-dialog'

vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const CATALOG = {
  canManage: true,
  canCreate: true,
  agentModeEnabled: true,
  autoRestricted: false,
  autoAllowedTools: null,
  events: [],
  tools: [
    {
      name: 'ws_overview',
      label: 'Consultando o workspace',
      description: 'Resumo do workspace',
      module: null,
      kind: 'READ',
    },
    {
      name: 'sd_list_tickets',
      label: 'Consultando chamados',
      description: 'Lista chamados',
      module: 'SERVICE_DESK',
      kind: 'READ',
    },
  ],
}

const agent = {
  id: 'ag1',
  tools: [{ toolName: 'ws_overview', mode: 'APPROVAL' as const }],
}

function setup() {
  return mockFetch([
    { match: /\/agents\/catalog$/, data: CATALOG },
    {
      method: 'PATCH',
      match: /\/agents\/ag1$/,
      data: { id: 'ag1', tools: [], version: null },
    },
  ])
}

function renderDialog(open = true, canEdit = true) {
  const onOpenChange = vi.fn()
  renderWithQuery(
    <SteelAgentSkillsDialog
      workspaceId='ws1'
      agent={agent}
      canEdit={canEdit}
      open={open}
      onOpenChange={onOpenChange}
    />,
  )
  return onOpenChange
}

describe('<SteelAgentSkillsDialog />', () => {
  it('opens as a modal with the tool picker', async () => {
    setup()
    renderDialog()
    expect(screen.getByRole('dialog', { name: 'Habilidades' })).toBeTruthy()
    expect(
      await screen.findByRole('checkbox', { name: 'Consultando chamados' }),
    ).toBeTruthy()
    expect(
      screen
        .getByRole('checkbox', { name: 'Consultando o workspace' })
        .getAttribute('aria-checked'),
    ).toBe('true')
  })

  it('renders nothing while closed', () => {
    setup()
    renderDialog(false)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('saves the selected tools and closes', async () => {
    const spy = setup()
    const onOpenChange = renderDialog()
    fireEvent.click(
      await screen.findByRole('checkbox', { name: 'Consultando chamados' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(fetchBody(spy, /agents\/ag1$/, 'PATCH')).toEqual({
        tools: [
          { toolName: 'ws_overview', mode: 'APPROVAL' },
          { toolName: 'sd_list_tickets', mode: 'APPROVAL' },
        ],
      }),
    )
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it('is read-only without permission to edit', async () => {
    setup()
    renderDialog(true, false)
    await screen.findByRole('checkbox', { name: 'Consultando chamados' })
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Fechar' })).toBeTruthy()
  })
})
