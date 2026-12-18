import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { notify } from '@/lib/notify'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { SteelAgentStatusSwitch } from '../steel-agent-status-switch'

vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

function setup(killActive = false) {
  return mockFetch([
    {
      match: /\/agents\/governance\?/,
      data: {
        killSwitch: {
          active: killActive,
          at: null,
          byName: null,
          reason: null,
        },
      },
    },
    {
      method: 'PATCH',
      match: /\/agents\/ag1$/,
      data: { id: 'ag1', enabled: true, version: null },
    },
  ])
}

function renderSwitch(
  over: { enabled?: boolean; canEdit?: boolean; canManage?: boolean } = {},
) {
  const { enabled = true, canEdit = true, canManage = true } = over
  return renderWithQuery(
    <SteelAgentStatusSwitch
      workspaceId='ws1'
      slug='acme'
      agent={{ id: 'ag1', enabled }}
      canEdit={canEdit}
      canManage={canManage}
    />,
  )
}

describe('<SteelAgentStatusSwitch />', () => {
  it('pauses an active agent and confirms with a toast', async () => {
    const spy = setup()
    renderSwitch()
    fireEvent.click(screen.getByRole('switch', { name: 'Pausar agente' }))
    await waitFor(() =>
      expect(fetchBody(spy, /agents\/ag1$/, 'PATCH')).toEqual({
        enabled: false,
      }),
    )
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Agente pausado.'),
    )
  })

  it('resumes a paused agent from the "Pausado" badge', async () => {
    const spy = setup()
    renderSwitch({ enabled: false })
    fireEvent.click(screen.getByRole('button', { name: 'Pausado' }))
    await waitFor(() =>
      expect(fetchBody(spy, /agents\/ag1$/, 'PATCH')).toEqual({
        enabled: true,
      }),
    )
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Agente ativado.'),
    )
  })

  it('is read-only without permission to edit', () => {
    setup()
    renderSwitch({ enabled: false, canEdit: false, canManage: false })
    expect(
      (screen.getByRole('button', { name: 'Pausado' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
    const toggle = screen.getByRole('switch', { name: 'Ativar agente' })
    expect(
      toggle.hasAttribute('data-disabled') ||
        toggle.getAttribute('aria-disabled') === 'true',
    ).toBe(true)
  })

  it('warns about the emergency pause and points to Governança', async () => {
    setup(true)
    renderSwitch()
    expect(await screen.findByText(/retome em/)).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Governança' }).getAttribute('href'),
    ).toBe('/acme/ai/agentes/governance')
  })

  it('shows no warning when the emergency pause is off', async () => {
    const spy = setup(false)
    renderSwitch()
    await waitFor(() =>
      expect(
        spy.mock.calls.some(([url]) => String(url).includes('governance')),
      ).toBe(true),
    )
    expect(screen.queryByText(/retome em/)).toBeNull()
  })

  it('does not read the emergency switch for non-managers', () => {
    const spy = setup(true)
    renderSwitch({ canManage: false })
    expect(spy).not.toHaveBeenCalled()
  })
})
