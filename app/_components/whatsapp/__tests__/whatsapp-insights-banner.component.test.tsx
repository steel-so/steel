import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { WhatsappInsightsBanner } from '../whatsapp-insights-banner'

vi.mock('next/navigation', () => ({
  useParams: () => ({ 'workspace-slug': 'agro' }),
}))

const insights = {
  needs: ['internet estável'],
  questions: ['Tem fidelidade?'],
  objections: ['Achou caro'],
  buyIntent: 'HIGH' as const,
  interestProduct: 'Fibra 500',
  interestProductId: 'p1',
}

describe('WhatsappInsightsBanner', () => {
  it('renders nothing without a link or a reading', () => {
    const { container } = render(
      <WhatsappInsightsBanner
        conversation={{ lead: null, crmCampaign: null, aiInsights: null }}
      />,
    )
    expect(container.childElementCount).toBe(0)
  })

  it('shows lead, campaign, product, intent and the three lists', () => {
    render(
      <WhatsappInsightsBanner
        conversation={{
          lead: { id: 'l1', name: 'Ana' },
          crmCampaign: { id: 'cp1', name: 'Black Friday' },
          aiInsights: insights,
        }}
      />,
    )
    expect(screen.getByRole('link', { name: 'Ana' }).getAttribute('href')).toBe(
      '/agro/crm/leads',
    )
    expect(screen.getByText('Black Friday')).toBeTruthy()
    expect(screen.getByText('Fibra 500')).toBeTruthy()
    expect(screen.getByText(/Intenção de compra: alta/)).toBeTruthy()
    expect(screen.getByText(/internet estável/)).toBeTruthy()
    expect(screen.getByText(/Tem fidelidade\?/)).toBeTruthy()
    expect(screen.getByText(/Achou caro/)).toBeTruthy()
  })
})
