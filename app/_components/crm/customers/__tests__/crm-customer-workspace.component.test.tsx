import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type {
  CrmCustomerDetailDTO,
  CrmCustomerRecordDTO,
} from '@/src/schemas/crm-customer-record.schema'
import { CrmCustomerWorkspace } from '../crm-customer-workspace'
import {
  CustomerStatusBadge,
  formatCustomerValue,
  formatProducts,
} from '../customer-parts'

const notify = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))

const WS = 'ws_1'
const BASE = `/api/workspaces/${WS}/crm`

function customer(
  overrides: Partial<CrmCustomerRecordDTO> = {},
): CrmCustomerRecordDTO {
  return {
    id: 'cu1',
    personId: 'p1',
    companyId: 'c1',
    name: 'Jane Doe',
    email: 'jane@acme.com',
    phone: '81999990000',
    avatar: null,
    companyName: 'Acme',
    status: 'ACTIVE',
    statusReason: null,
    statusChangedAt: '2026-12-01T12:00:00.000Z',
    statusAuto: false,
    customerSince: '2026-11-10T12:00:00.000Z',
    sourceLeadId: 'l1',
    accountOwnerId: 'u1',
    accountOwnerName: 'Vendedora Silva',
    products: ['Internet 500MB', 'Telefonia', 'Câmeras'],
    activeContracts: 3,
    mrr: 120,
    totalValue: 420,
    nextDueAt: '2027-01-10T12:00:00.000Z',
    lastActivityAt: '2026-12-01T12:00:00.000Z',
    createdAt: '2026-11-10T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
    ...overrides,
  }
}

const ACTIVE = customer()
const INACTIVE = customer({
  id: 'cu2',
  name: 'Globex Ltda',
  email: null,
  phone: null,
  companyName: null,
  personId: null,
  status: 'INACTIVE',
  statusReason: 'Cancelou o plano',
  products: [],
  activeContracts: 0,
  mrr: 0,
  totalValue: 0,
  nextDueAt: null,
  accountOwnerId: null,
  accountOwnerName: null,
})

function detailOf(row: CrmCustomerRecordDTO): CrmCustomerDetailDTO {
  return { ...row, contracts: [], sourceLead: null }
}

function setup() {
  return mockFetch([
    {
      match: `${BASE}/customers/records`,
      data: {
        items: [ACTIVE, INACTIVE],
        counts: { all: 2, active: 1, inactive: 1 },
      },
    },
    { match: `${BASE}/members`, data: [{ id: 'u1', name: 'Vendedora Silva' }] },
    {
      match: `${BASE}/customers/cu1/status`,
      method: 'PATCH',
      handler: (_u, init) => ({
        ...detailOf(ACTIVE),
        ...JSON.parse(String(init?.body)),
        status: 'INACTIVE',
      }),
    },
    { match: `${BASE}/customers/cu1`, data: detailOf(ACTIVE) },
    { match: `${BASE}/customers/cu2`, data: detailOf(INACTIVE) },
  ])
}

beforeEach(() => {
  vi.clearAllMocks()
  window.history.replaceState(null, '', '/demo/crm/customers')
})

describe('customer formatters', () => {
  it('shows MRR before the total and a dash without contracts', () => {
    expect(formatCustomerValue(120, 420)).toMatch(/120,00.*\/.*420,00/)
    expect(formatCustomerValue(0, 0)).toBe('—')
  })

  it('folds the products beyond two into a counter', () => {
    expect(formatProducts([])).toBe('—')
    expect(formatProducts(['A', 'B'])).toBe('A, B')
    expect(formatProducts(['A', 'B', 'C', 'D'])).toBe('A, B +2')
  })

  it('labels the status', () => {
    renderWithQuery(<CustomerStatusBadge status='INACTIVE' />)
    expect(screen.getByText('Inativo')).toBeTruthy()
  })
})

describe('<CrmCustomerWorkspace />', () => {
  it('renders the agreed columns and one row per customer', async () => {
    setup()
    renderWithQuery(<CrmCustomerWorkspace workspaceId={WS} slug='demo' />)

    await screen.findByText('Jane Doe')
    for (const header of [
      'Nome',
      'Telefone',
      'E-mail',
      'Empresa',
      'Status',
      'Produtos contratados',
      'Valor (MRR / total)',
      'Próximo vencimento',
      'Responsável',
      'Cliente desde',
    ]) {
      expect(screen.getByRole('columnheader', { name: header })).toBeTruthy()
    }

    const row = screen.getByRole('row', { name: /Jane Doe/ })
    expect(within(row).getByText('jane@acme.com')).toBeTruthy()
    expect(within(row).getByText('Acme')).toBeTruthy()
    expect(within(row).getByText('Ativo')).toBeTruthy()
    expect(within(row).getByText('Internet 500MB, Telefonia +1')).toBeTruthy()
    expect(within(row).getByText('Vendedora Silva')).toBeTruthy()
    expect(screen.getByRole('row', { name: /Globex Ltda/ })).toBeTruthy()
  })

  it('counts customers by status and filters on click', async () => {
    setup()
    renderWithQuery(<CrmCustomerWorkspace workspaceId={WS} slug='demo' />)
    await screen.findByText('Jane Doe')

    const group = screen.getByRole('group', { name: 'Status do cliente' })
    expect(
      within(group).getByRole('button', { name: /Todos\s*2/ }),
    ).toBeTruthy()

    fireEvent.click(within(group).getByRole('button', { name: /Inativos\s*1/ }))
    expect(screen.queryByText('Jane Doe')).toBeNull()
    expect(screen.getByText('Globex Ltda')).toBeTruthy()

    fireEvent.click(within(group).getByRole('button', { name: /Ativos\s*1/ }))
    expect(screen.getByText('Jane Doe')).toBeTruthy()
    expect(screen.queryByText('Globex Ltda')).toBeNull()
  })

  it('searches by product name', async () => {
    setup()
    renderWithQuery(<CrmCustomerWorkspace workspaceId={WS} slug='demo' />)
    await screen.findByText('Jane Doe')

    fireEvent.change(screen.getByLabelText('Buscar clientes…'), {
      target: { value: 'telefonia' },
    })

    expect(screen.getByText('Jane Doe')).toBeTruthy()
    expect(screen.queryByText('Globex Ltda')).toBeNull()
  })

  it('opens the quick-look sheet with the details and a link to the full page', async () => {
    setup()
    renderWithQuery(<CrmCustomerWorkspace workspaceId={WS} slug='demo' />)
    fireEvent.click(await screen.findByText('Jane Doe'))

    await screen.findByText('Detalhe do cliente')
    expect(screen.getAllByText('Cliente desde')).toHaveLength(2)
    expect(screen.getAllByText('Produtos contratados')).toHaveLength(2)
    expect(screen.getByText('3 contratos ativos')).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Ver detalhes' }).getAttribute('href'),
    ).toBe('/demo/crm/customers/cu1')
  })

  it('asks for a reason before inactivating and sends it', async () => {
    const spy = setup()
    renderWithQuery(<CrmCustomerWorkspace workspaceId={WS} slug='demo' />)
    fireEvent.click(await screen.findByText('Jane Doe'))

    fireEvent.click(
      await screen.findByRole('button', { name: 'Inativar cliente' }),
    )
    const submit = await screen.findByRole('button', { name: 'Inativar' })
    expect((submit as HTMLButtonElement).disabled).toBe(true)

    fireEvent.change(screen.getByLabelText('Motivo'), {
      target: { value: 'Cancelou o plano' },
    })
    fireEvent.click(submit)

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Cliente inativado'),
    )
    expect(fetchBody(spy, `${BASE}/customers/cu1/status`, 'PATCH')).toEqual({
      status: 'INACTIVE',
      reason: 'Cancelou o plano',
    })
  })

  it('shows the empty state when there are no customers', async () => {
    mockFetch([
      {
        match: `${BASE}/customers/records`,
        data: { items: [], counts: { all: 0, active: 0, inactive: 0 } },
      },
      { match: `${BASE}/members`, data: [] },
    ])
    renderWithQuery(<CrmCustomerWorkspace workspaceId={WS} slug='demo' />)

    expect(await screen.findByText(/ainda não tem clientes/)).toBeTruthy()
  })
})
