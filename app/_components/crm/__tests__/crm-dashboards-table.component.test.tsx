import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import '@/src/__tests__/helpers/dom-matchers'
import { CrmDashboardsTable } from '../crm-dashboards-table'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}))
vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/hooks/use-crm-workspace-lookups', () => {
  const kinds = [
    'users',
    'companies',
    'people',
    'opportunities',
    'pipelines',
    'stages',
    'products',
  ]
  return {
    useCrmWorkspaceLookups: () => ({
      lookups: {
        maps: Object.fromEntries(
          kinds.map((kind) => [
            kind,
            kind === 'users' ? { u1: 'Ana Souza' } : {},
          ]),
        ),
        options: Object.fromEntries(kinds.map((kind) => [kind, []])),
      },
    }),
  }
})

const DASHBOARD = {
  id: 'd1',
  title: 'Vendas do mês',
  createdById: 'u1',
  createdAt: '2026-01-10T12:00:00.000Z',
  updatedAt: '2026-01-11T12:00:00.000Z',
}

function setup(extra: Parameters<typeof mockFetch>[0] = []) {
  const spy = mockFetch([
    ...extra,
    { match: '/crm/dashboards', data: [DASHBOARD] },
  ])
  renderWithQuery(<CrmDashboardsTable workspaceId='ws_1' slug='acme' />)
  return spy
}

describe('<CrmDashboardsTable />', () => {
  it('lists dashboards and opens one on row click, without a side panel', async () => {
    setup()
    fireEvent.click(await screen.findByText('Vendas do mês'))
    expect(push).toHaveBeenCalledWith('/acme/crm/dashboards/d1')
    expect(screen.getByText('Ana Souza')).toBeInTheDocument()
  })

  it('exposes the tour anchors of the old table', async () => {
    setup()
    await screen.findByText('Vendas do mês')
    expect(
      document.querySelector('[data-tour="crm-table-search"]'),
    ).not.toBeNull()
    expect(document.querySelector('[data-tour="crm-table-new"]')).not.toBeNull()
  })

  it('creates a dashboard and opens it', async () => {
    const spy = setup([
      {
        method: 'POST',
        match: '/crm/dashboards',
        data: { ...DASHBOARD, id: 'd2', title: 'Funil' },
      },
    ])
    await screen.findByText('Vendas do mês')
    fireEvent.click(screen.getByRole('button', { name: 'Novo painel' }))
    const dialog = within(await screen.findByRole('dialog'))
    fireEvent.change(dialog.getByLabelText('Título'), {
      target: { value: 'Funil' },
    })
    fireEvent.click(await dialog.findByRole('button', { name: 'Criar' }))
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith('/acme/crm/dashboards/d2'),
    )
    expect(fetchBody(spy, '/crm/dashboards')).toEqual({ title: 'Funil' })
  })

  it('renames a dashboard from the row menu', async () => {
    const spy = setup([
      {
        method: 'PATCH',
        match: '/crm/dashboards/d1',
        data: { ...DASHBOARD, title: 'Vendas Q1' },
      },
    ])
    await screen.findByText('Vendas do mês')
    fireEvent.click(
      screen.getByRole('button', { name: 'Ações de Vendas do mês' }),
    )
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Renomear' }))
    const dialog = within(await screen.findByRole('dialog'))
    fireEvent.change(dialog.getByLabelText('Nome do painel'), {
      target: { value: 'Vendas Q1' },
    })
    fireEvent.click(dialog.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('Vendas Q1')).toBeInTheDocument()
    expect(fetchBody(spy, '/crm/dashboards/d1', 'PATCH')).toEqual({
      title: 'Vendas Q1',
    })
  })
})
