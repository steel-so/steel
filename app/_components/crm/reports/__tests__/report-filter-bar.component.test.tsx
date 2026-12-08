import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { CrmReportFilterOptionsDTO } from '@/types/crm-report-hub'
import { ReportFilterBar, reportFilterGroups } from '../report-filter-bar'

const OPTIONS: CrmReportFilterOptionsDTO = {
  campaigns: [{ id: 'c1', name: 'Black Friday' }],
  users: [{ id: 'u1', name: 'Ana' }],
  teams: [],
  products: [],
  segments: ['Varejo'],
  origins: ['WEBSITE'],
  stages: [{ value: 'NEW', label: 'Novo' }],
}

describe('ReportFilterBar', () => {
  it('offers every filter of the contract', () => {
    expect(reportFilterGroups(OPTIONS).map((g) => g.key)).toEqual([
      'campaignIds',
      'origins',
      'productIds',
      'segments',
      'channels',
      'userIds',
      'teamIds',
      'stages',
      'temperatures',
      'states',
      'customerStatus',
    ])
  })

  it('switches to a preset period and drops a custom range', () => {
    const onChange = vi.fn()
    render(
      <ReportFilterBar
        value={{ from: '2026-01-01', to: '2026-01-31' }}
        options={OPTIONS}
        onChange={onChange}
      />,
    )
    expect(screen.getByLabelText('Data inicial')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Período'), {
      target: { value: '7d' },
    })
    expect(onChange).toHaveBeenCalledWith({ period: '7d' })
  })

  it('opens the custom range from the period select', () => {
    const onChange = vi.fn()
    render(<ReportFilterBar value={{ period: '30d' }} onChange={onChange} />)
    expect(screen.queryByLabelText('Data inicial')).toBeNull()
    fireEvent.change(screen.getByLabelText('Período'), {
      target: { value: 'custom' },
    })
    const next = onChange.mock.calls[0][0]
    expect(next.from).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(next.to).toBe(next.from)
    expect(next.period).toBeUndefined()
  })

  it('sets a date of the custom range', () => {
    const onChange = vi.fn()
    render(
      <ReportFilterBar
        value={{ from: '2026-01-01', to: '2026-01-31' }}
        onChange={onChange}
      />,
    )
    fireEvent.change(screen.getByLabelText('Data final'), {
      target: { value: '2026-02-15' },
    })
    expect(onChange).toHaveBeenCalledWith({
      from: '2026-01-01',
      to: '2026-02-15',
    })
  })

  it('shows the count of a selected filter and clears the lists', () => {
    const onChange = vi.fn()
    render(
      <ReportFilterBar
        value={{ period: '30d', channels: 'EMAIL,WHATSAPP' }}
        options={OPTIONS}
        onChange={onChange}
      />,
    )
    expect(screen.getByLabelText('Filtrar por Canal').textContent).toContain(
      '(2)',
    )
    fireEvent.click(screen.getByText('Limpar filtros'))
    expect(onChange).toHaveBeenCalledWith({ period: '30d' })
  })

  it('only offers save and restore when handlers are given', () => {
    const onSave = vi.fn()
    render(
      <ReportFilterBar value={{}} onChange={vi.fn()} onSaveView={onSave} />,
    )
    expect(screen.queryByText('Restaurar padrão')).toBeNull()
    fireEvent.click(screen.getByText('Salvar visão'))
    expect(onSave).toHaveBeenCalled()
  })
})
