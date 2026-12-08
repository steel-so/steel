import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import { CrmCloseForecastSummary } from '../crm-close-forecast-summary'
import { CrmForecastBoard } from '../crm-forecast-board'

vi.mock('@/lib/notify', () => ({
  notify: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}))

const policy = { warningEnabled: true, lateStageProbability: 50 }

describe('<CrmCloseForecastSummary />', () => {
  it('shows the close date and the weighted value', async () => {
    mockFetch([
      {
        match: /close-forecast$/,
        data: {
          opportunityId: 'o1',
          closeDate: '2026-12-31T12:00:00.000Z',
          amount: 1000,
          probability: 60,
          weightedAmount: 600,
          stageName: 'Proposta',
          missingCloseDateWarning: false,
          policy,
        },
      },
    ])
    render(<CrmCloseForecastSummary workspaceId='ws1' opportunityId='o1' />)

    expect(await screen.findByText('Fechamento previsto')).toBeTruthy()
    expect(screen.getByText(/31 de dezembro de 2026/)).toBeTruthy()
    expect(screen.getByText(/R\$\s?600,00/)).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('warns, without blocking, when a late-stage deal has no date', async () => {
    mockFetch([
      {
        match: /close-forecast$/,
        data: {
          opportunityId: 'o1',
          closeDate: null,
          amount: 1000,
          probability: 80,
          weightedAmount: 800,
          stageName: 'Negociação',
          missingCloseDateWarning: true,
          policy,
        },
      },
    ])
    render(<CrmCloseForecastSummary workspaceId='ws1' opportunityId='o1' />)

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText('Sem data')).toBeTruthy()
    expect(screen.getByLabelText('Data de fechamento prevista')).toBeTruthy()
  })
})

describe('<CrmForecastBoard /> data-quality bucket', () => {
  it('lists the open deals without a close date', async () => {
    mockFetch([
      {
        match: '/crm/forecast?period=MONTH',
        data: {
          period: 'MONTH',
          rows: [],
          noCloseDate: {
            count: 1,
            amount: 1000,
            weightedAmount: 500,
            items: [
              {
                id: 'o1',
                name: 'Contrato Acme',
                ownerId: 'u1',
                ownerName: 'Ana Souza',
                amount: 1000,
                probability: 50,
                stageName: 'Proposta',
              },
            ],
          },
        },
      },
      { match: /close-date-policy$/, data: policy },
    ])
    render(<CrmForecastBoard workspaceId='ws1' />)

    expect(await screen.findByText('Contrato Acme')).toBeTruthy()
    expect(screen.getByText('Sem data de fechamento')).toBeTruthy()
    expect(
      await screen.findByLabelText(/Avisar em etapa avançada/),
    ).toBeTruthy()
  })
})
