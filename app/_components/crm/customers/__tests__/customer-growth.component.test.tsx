import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { CrmCustomerRenewals } from '../crm-customer-renewals'
import {
  CustomerOpportunitiesTab,
  ExpansionPanel,
} from '../customer-growth-panels'

const notify = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))

const WS = 'ws_1'
const BASE = `/api/workspaces/${WS}/crm`

beforeEach(() => {
  vi.clearAllMocks()
})

describe('<ExpansionPanel />', () => {
  const suggestion = {
    productId: 'p2',
    name: 'Backup em nuvem',
    relation: 'COMPLEMENT',
    kind: 'CROSS_SELL',
    source: 'RULE',
    basedOnProductId: 'p1',
    reason: 'Combina com Internet',
    note: null,
    unitPrice: 90,
    billingType: 'MONTHLY',
    priceSource: 'PRICE_LIST',
  }

  it('lists the suggestions and opens a deal with one click', async () => {
    const spy = mockFetch([
      {
        match: `${BASE}/customers/cu1/recommendations`,
        data: [suggestion],
      },
      {
        match: `${BASE}/customers/cu1/opportunities`,
        method: 'POST',
        status: 201,
        data: { id: 'op1' },
      },
    ])
    renderWithQuery(<ExpansionPanel workspaceId={WS} customerId='cu1' />)

    await screen.findByText('Backup em nuvem')
    fireEvent.click(screen.getByRole('button', { name: 'Criar oportunidade' }))

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Oportunidade criada'),
    )
    expect(
      fetchBody(spy, `${BASE}/customers/cu1/opportunities`, 'POST'),
    ).toEqual({ kind: 'CROSS_SELL', productId: 'p2' })
  })

  it('explains the empty state', async () => {
    mockFetch([{ match: `${BASE}/customers/cu1/recommendations`, data: [] }])
    renderWithQuery(<ExpansionPanel workspaceId={WS} customerId='cu1' />)
    expect(await screen.findByText(/Nenhuma sugestão/)).toBeTruthy()
  })
})

describe('<CustomerOpportunitiesTab />', () => {
  it('shows every kind and the totals', async () => {
    mockFetch([
      {
        match: `${BASE}/customers/cu1/opportunities`,
        data: {
          items: [
            {
              id: 'o1',
              name: 'Upsell · Plano Pro',
              kind: 'UPSELL',
              amount: 500,
              productId: 'p1',
              productName: 'Plano Pro',
              stageId: 's1',
              stageName: 'Negociação',
              stageCategory: 'OPEN',
              ownerId: 'u1',
              ownerName: 'Vendedora',
              closeDate: null,
              wonAt: null,
              createdAt: '2026-12-01T12:00:00.000Z',
            },
            {
              id: 'o2',
              name: 'Renovação · Acme',
              kind: 'RENEWAL',
              amount: 1200,
              productId: null,
              productName: null,
              stageId: 's2',
              stageName: 'Ganho',
              stageCategory: 'WON',
              ownerId: null,
              ownerName: null,
              closeDate: null,
              wonAt: '2026-12-02T12:00:00.000Z',
              createdAt: '2026-12-01T12:00:00.000Z',
            },
          ],
          totals: { count: 2, openValue: 500, wonValue: 1200, lostValue: 0 },
        },
      },
    ])
    renderWithQuery(
      <CustomerOpportunitiesTab
        workspaceId={WS}
        slug='demo'
        customer={{
          id: 'cu1',
          name: 'Jane Doe',
          companyName: 'Acme',
          accountOwnerName: 'Vendedora',
        }}
      />,
    )

    await screen.findByText('Upsell · Plano Pro')
    expect(screen.getByText('Renovação · Acme')).toBeTruthy()
    expect(screen.getByTestId('opportunities-open-value').textContent).toMatch(
      /500,00/,
    )
    expect(screen.getByTestId('opportunities-won-value').textContent).toMatch(
      /1\.200,00/,
    )
  })
})

describe('<CrmCustomerRenewals />', () => {
  const row = (overrides: Record<string, unknown>) => ({
    contractId: 'ct1',
    customerId: 'cu1',
    customerName: 'Jane Doe',
    contractName: 'Plano Anual',
    productId: 'p1',
    value: 1200,
    billingType: 'YEARLY',
    dueAt: '2027-01-10T12:00:00.000Z',
    daysUntilDue: 20,
    bucket: 'D0_30',
    autoRenew: false,
    contractStatus: 'ACTIVE',
    renewalStatus: 'PENDING',
    churnReason: null,
    ownerId: 'u1',
    ownerName: 'Vendedora',
    opportunityId: null,
    ...overrides,
  })

  it('renders the KPIs and one row per contract with its bucket', async () => {
    mockFetch([
      { match: `${BASE}/members`, data: [{ id: 'u1', name: 'Vendedora' }] },
      {
        match: `${BASE}/customers/renewals`,
        data: {
          rows: [
            row({}),
            row({
              contractId: 'ct2',
              contractName: 'Atrasado',
              bucket: 'OVERDUE',
              daysUntilDue: -4,
            }),
          ],
          buckets: [],
          kpis: {
            renewedCount: 3,
            lostCount: 1,
            renewalRate: 0.75,
            renewedValue: 3000,
            churnedValue: 500,
            valueAtRisk: 1700,
            periodDays: 90,
          },
        },
      },
    ])
    renderWithQuery(<CrmCustomerRenewals workspaceId={WS} slug='demo' />)

    await screen.findByText('Plano Anual')
    expect(screen.getByTestId('renewal-kpis').textContent).toMatch(/75/)
    expect(screen.getByText('Atrasado')).toBeTruthy()
    expect(screen.getByTestId('bucket-D0_30')).toBeTruthy()
    expect(screen.getByTestId('bucket-OVERDUE')).toBeTruthy()
  })

  it('shows the empty message when nothing is due', async () => {
    mockFetch([
      { match: `${BASE}/members`, data: [] },
      {
        match: `${BASE}/customers/renewals`,
        data: {
          rows: [],
          buckets: [],
          kpis: {
            renewedCount: 0,
            lostCount: 0,
            renewalRate: null,
            renewedValue: 0,
            churnedValue: 0,
            valueAtRisk: 0,
            periodDays: 90,
          },
        },
      },
    ])
    renderWithQuery(<CrmCustomerRenewals workspaceId={WS} slug='demo' />)
    expect(
      await screen.findByText('Nenhum contrato para renovar neste filtro.'),
    ).toBeTruthy()
  })
})
