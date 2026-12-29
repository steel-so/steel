import { fireEvent, screen, waitFor } from '@testing-library/react'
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
import { formatCustomerValue } from '../customer-parts'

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
})

describe('<CrmCustomerWorkspace />', () => {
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
})
