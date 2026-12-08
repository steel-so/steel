import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import type { CrmOpportunityLineItemDTO } from '@/types/crm-opportunity'
import { CrmOpportunityLineItems } from '../crm-opportunity-line-items'

vi.mock('@/lib/notify', () => ({
  notify: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}))

function item(overrides: Partial<CrmOpportunityLineItemDTO>) {
  return {
    id: 'li1',
    opportunityId: 'o1',
    productId: 'p1',
    name: 'Plano Pro',
    quantity: 1,
    unitPrice: 100,
    discountPct: 0,
    billingType: 'MONTHLY',
    total: 100,
    position: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as CrmOpportunityLineItemDTO
}

describe('<CrmOpportunityLineItems /> with plans', () => {
  it('shows the discount breakdown and the monthly recurrence of a plan', async () => {
    mockFetch([
      {
        match: /line-items$/,
        data: [
          item({ id: 'a', quantity: 2, discountPct: 10, total: 180 }),
          item({
            id: 'b',
            name: 'Implantação',
            billingType: 'ONE_TIME',
            unitPrice: 500,
            total: 500,
          }),
        ],
      },
    ])

    render(
      <CrmOpportunityLineItems
        workspaceId='ws1'
        opportunityId='o1'
        productOptions={[]}
      />,
    )

    expect(await screen.findByText('Subtotal')).toBeTruthy()
    expect(screen.getByText('Descontos')).toBeTruthy()
    expect(screen.getByText('Recorrência mensal')).toBeTruthy()
    expect(screen.getByText(/R\$\s?680,00/)).toBeTruthy()
    expect(screen.getByText(/\/mês/)).toBeTruthy()
  })

  it('offers the price list selector when the workspace has active lists', async () => {
    mockFetch([
      { match: /line-items$/, data: [] },
      {
        match: /crm\/price-lists$/,
        data: [
          {
            id: 'pl1',
            workspaceId: 'ws1',
            name: 'Parceiros',
            currency: 'BRL',
            active: true,
            validFrom: null,
            validUntil: null,
            createdById: 'u1',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
            items: [],
          },
        ],
      },
    ])

    render(
      <CrmOpportunityLineItems
        workspaceId='ws1'
        opportunityId='o1'
        productOptions={[]}
        catalog={[
          {
            id: 'p1',
            workspaceId: 'ws1',
            name: 'Plano Pro',
            sku: null,
            description: null,
            unitPrice: 100,
            currency: 'BRL',
            billingType: 'MONTHLY',
            kind: 'PLAN',
            active: true,
            ownerId: null,
            teamUserIds: [],
            position: 0,
            createdById: 'u1',
            updatedById: null,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ]}
      />,
    )

    expect(await screen.findByLabelText('Tabela de preços')).toBeTruthy()
  })
})
