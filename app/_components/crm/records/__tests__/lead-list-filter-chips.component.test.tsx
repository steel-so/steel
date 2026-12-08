import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  LeadListFilterChips,
  periodLabel,
} from '@/app/_components/crm/records/lead-list-filter-chips'

const all = {
  stage: 'PROPOSAL_SENT',
  ownerId: 'u1',
  from: '2026-12-01',
  to: '2026-12-31',
} as const

describe('LeadListFilterChips', () => {
  it('renders nothing without active filters', () => {
    const { container } = render(
      <LeadListFilterChips filters={{}} onChange={vi.fn()} />,
    )
    expect(container.firstChild).toBeNull()
  })

  it('shows a chip for the stage, the owner and the period', () => {
    render(
      <LeadListFilterChips filters={all} ownerName='Ana' onChange={vi.fn()} />,
    )
    expect(screen.getByText('Estágio: Proposta enviada')).toBeTruthy()
    expect(screen.getByText('Vendedor: Ana')).toBeTruthy()
    expect(screen.getByText('Captados: 01/12/2026 a 31/12/2026')).toBeTruthy()
  })

  it('removes only the stage when its chip is dismissed', () => {
    const onChange = vi.fn()
    render(
      <LeadListFilterChips filters={all} ownerName='Ana' onChange={onChange} />,
    )
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Remover filtro Estágio: Proposta enviada',
      }),
    )
    expect(onChange).toHaveBeenCalledWith({
      ownerId: 'u1',
      from: '2026-12-01',
      to: '2026-12-31',
    })
  })

  it('removes only the owner when its chip is dismissed', () => {
    const onChange = vi.fn()
    render(
      <LeadListFilterChips filters={all} ownerName='Ana' onChange={onChange} />,
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Remover filtro Vendedor: Ana' }),
    )
    expect(onChange).toHaveBeenCalledWith({
      stage: 'PROPOSAL_SENT',
      from: '2026-12-01',
      to: '2026-12-31',
    })
  })

  it('removes both ends of the period with a single chip', () => {
    const onChange = vi.fn()
    render(
      <LeadListFilterChips filters={all} ownerName='Ana' onChange={onChange} />,
    )
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Remover filtro Captados: 01/12/2026 a 31/12/2026',
      }),
    )
    expect(onChange).toHaveBeenCalledWith({
      stage: 'PROPOSAL_SENT',
      ownerId: 'u1',
    })
  })

  it('falls back to a generic owner label when the member is unknown', () => {
    render(
      <LeadListFilterChips filters={{ ownerId: 'gone' }} onChange={vi.fn()} />,
    )
    expect(screen.getByText('Vendedor: Responsável')).toBeTruthy()
  })
})

describe('periodLabel', () => {
  it('describes a single day, an open start and an open end', () => {
    expect(periodLabel('2026-12-05', '2026-12-05')).toBe('05/12/2026')
    expect(periodLabel('2026-12-05')).toBe('a partir de 05/12/2026')
    expect(periodLabel(undefined, '2026-12-05')).toBe('até 05/12/2026')
    expect(periodLabel()).toBeNull()
  })
})
