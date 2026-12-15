import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import {
  CampaignPaceCard,
  CampaignPaceField,
  estimatedDuration,
} from '../campaign-pace-field'
import { campaign, WS } from './fixtures'

describe('estimatedDuration', () => {
  it('should format recipients x interval', () => {
    expect(estimatedDuration(200, 30)).toBe('1 h 40 min')
    expect(estimatedDuration(120, 30)).toBe('1 h')
    expect(estimatedDuration(10, 30)).toBe('5 min')
    expect(estimatedDuration(1, 5)).toBe('menos de 1 minuto')
  })
})

describe('CampaignPaceField', () => {
  it('should pick a level and show the estimate', () => {
    const onChange = vi.fn()
    renderWithQuery(
      <CampaignPaceField value={30} onChange={onChange} recipients={200} />,
    )
    expect(
      screen
        .getByRole('button', { name: /Padrão/ })
        .getAttribute('aria-pressed'),
    ).toBe('true')
    expect(screen.getByText('1 h 40 min')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Cauteloso\s*45 s/ }))
    expect(onChange).toHaveBeenCalledWith(45)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('should warn about the risk at the aggressive level', () => {
    renderWithQuery(<CampaignPaceField value={5} onChange={vi.fn()} />)
    expect(screen.getByRole('alert').textContent).toMatch(/131049\/131026/)
  })

  it('should explain an old campaign without interval and the live notice', () => {
    renderWithQuery(
      <CampaignPaceField value={null} onChange={vi.fn()} running />,
    )
    expect(screen.getByText(/ritmo mínimo do provedor/)).toBeTruthy()
    expect(screen.getByText(/só para os próximos lotes/)).toBeTruthy()
  })
})

describe('CampaignPaceCard', () => {
  it('should save only the pace of a running campaign', async () => {
    const spy = mockFetch([
      {
        method: 'PATCH',
        match: '/crm/campaigns/c1',
        data: campaign({
          id: 'c1',
          status: 'SENDING',
          sendIntervalSeconds: 45,
        }),
      },
    ])
    renderWithQuery(
      <CampaignPaceCard
        workspaceId={WS}
        campaign={campaign({ id: 'c1', status: 'SENDING' })}
      />,
    )
    const save = screen.getByRole('button', { name: 'Salvar ritmo' })
    expect((save as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /^Cauteloso\s*45 s/ }))
    fireEvent.click(save)
    await waitFor(() =>
      expect(fetchBody(spy, '/crm/campaigns/c1', 'PATCH')).toEqual({
        sendIntervalSeconds: 45,
      }),
    )
  })
})
