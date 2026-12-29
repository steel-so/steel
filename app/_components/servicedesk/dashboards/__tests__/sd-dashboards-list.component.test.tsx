import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import type { CrmDashboardDTO } from '@/types/crm-dashboard'
import { SdDashboardsList } from '../sd-dashboards-list'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/servicedesk/dashboards',
}))

const WS = 'ws-1'
const LIST_URL = `/api/workspaces/${WS}/servicedesk/dashboards`

function dashboard(overrides: Partial<CrmDashboardDTO> = {}): CrmDashboardDTO {
  return {
    id: 'd1',
    title: 'Dashboard analítico',
    workspaceId: WS,
    module: 'SERVICE_DESK',
    createdById: 'u1',
    updatedById: null,
    position: 0,
    settings: { pages: ['Tela 1'] },
    createdAt: '2026-09-20T12:00:00.000Z',
    updatedAt: '2026-09-21T12:00:00.000Z',
    ...overrides,
  }
}

function renderList(
  props: Partial<Parameters<typeof SdDashboardsList>[0]> = {},
  routes: Parameters<typeof mockFetch>[0] = [],
  items: CrmDashboardDTO[] = [
    dashboard(),
    dashboard({ id: 'd2', title: 'KPIs' }),
  ],
) {
  const spy = mockFetch([...routes, { match: LIST_URL, data: items }])
  renderWithQuery(
    <SdDashboardsList
      workspaceId={WS}
      slug='acme'
      canCreate
      canEdit
      canDelete
      {...props}
    />,
  )
  return spy
}

describe('<SdDashboardsList />', () => {
  it('shows the empty state and hides the create button without permission', async () => {
    renderList({ canCreate: false }, [], [])

    expect(await screen.findByText('Nenhum painel por aqui ainda')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Novo painel/ })).toBeNull()
  })
})
