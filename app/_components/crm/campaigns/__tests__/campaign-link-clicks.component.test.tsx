import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import { CampaignLinkClicks } from '../campaign-link-clicks'

const CLICK = {
  id: 'k1',
  recipientId: 'r1',
  name: 'Ana Souza',
  email: 'ana@acme.com',
  url: 'https://acme.com/oferta',
  clickedAt: '2026-10-09T13:06:00.000Z',
  ipAddress: null,
  userAgent: null,
}

describe('CampaignLinkClicks', () => {
  it('lists who clicked which link', async () => {
    mockFetch([
      {
        match: '/crm/campaigns/c1/link-clicks',
        data: { items: [CLICK], total: 1, page: 1, pageSize: 20 },
      },
    ])
    renderWithQuery(<CampaignLinkClicks workspaceId='ws1' campaignId='c1' />)
    expect(await screen.findByText(/Ana Souza/)).toBeTruthy()
    expect(screen.getByText('https://acme.com/oferta')).toBeTruthy()
  })

  it('filters by link and shows the empty state', async () => {
    const spy = mockFetch([
      {
        match: '/crm/campaigns/c1/link-clicks',
        data: { items: [], total: 0, page: 1, pageSize: 20 },
      },
    ])
    renderWithQuery(<CampaignLinkClicks workspaceId='ws1' campaignId='c1' />)
    expect(
      await screen.findByText('Nenhum clique registrado nos links ainda.'),
    ).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Filtrar por link'), {
      target: { value: 'https://acme.com/x' },
    })
    await waitFor(() =>
      expect(
        spy.mock.calls.some(([input]) =>
          String(input).includes('url=https%3A%2F%2Facme.com%2Fx'),
        ),
      ).toBe(true),
    )
  })
})
