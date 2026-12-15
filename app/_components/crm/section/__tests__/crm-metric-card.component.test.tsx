import { StarIcon } from '@hugeicons-pro/core-stroke-rounded'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CrmMetricCard } from '../crm-metric-card'

describe('<CrmMetricCard />', () => {
  it('offers the explanation as a keyboard-focusable button', () => {
    render(
      <CrmMetricCard
        icon={StarIcon}
        label='Pontos acumulados'
        value={12}
        info='Sem teto'
      />,
    )
    const button = screen.getByRole('button', { name: 'Sem teto' })
    button.focus()
    expect(document.activeElement).toBe(button)
  })

  it('opens the explanation on click, which is also how a tap works', async () => {
    render(
      <CrmMetricCard
        icon={StarIcon}
        label='Pontos acumulados'
        value={12}
        info='Sem teto'
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Sem teto' }))
    expect(await screen.findByText('Sem teto')).toBeTruthy()
  })

  it('has no button without an explanation', () => {
    render(<CrmMetricCard icon={StarIcon} label='Campanhas' value={3} />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
