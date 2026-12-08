import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import { CrmCampaignsOverview } from '../crm-campaigns-overview'

function routes(clickRate: unknown) {
  mockFetch([
    { match: '/crm/campaigns', data: [] },
    { match: '/crm/newsletters', data: [] },
    { match: '/crm/mailing-lists', data: [] },
    { match: '/crm/email-click-rate', data: clickRate },
  ])
}

describe('CrmCampaignsOverview click rate', () => {
  it('shows the joined click rate with the split per product', async () => {
    routes({
      total: { delivered: 400, clicked: 70, ratePercent: 17.5 },
      campaigns: { delivered: 100, clicked: 10, ratePercent: 10 },
      newsletters: { delivered: 300, clicked: 60, ratePercent: 20 },
    })
    renderWithQuery(<CrmCampaignsOverview workspaceId='ws1' base='/x' />)
    expect(await screen.findByText('Taxa de clique')).toBeTruthy()
    expect(await screen.findByText('17,5%')).toBeTruthy()
    expect(screen.getByText('Campanhas 10,0% · Newsletters 20,0%')).toBeTruthy()
  })

  it('shows a dash when nothing was delivered', async () => {
    const empty = { delivered: 0, clicked: 0, ratePercent: null }
    routes({ total: empty, campaigns: empty, newsletters: empty })
    renderWithQuery(<CrmCampaignsOverview workspaceId='ws1' base='/x' />)
    expect(await screen.findByText('Campanhas — · Newsletters —')).toBeTruthy()
  })
})
