import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ReportResult } from '@/src/lib/crm-reports/types'
import { sortRows } from '../report-data-table'
import { ReportResultView } from '../report-result-view'

const kpi = (key: string, value: number) => ({
  key,
  label: `KPI ${key}`,
  value,
  format: 'int' as const,
})

const RESULT: ReportResult = {
  id: 'campaigns',
  title: 'Campanhas',
  generatedAt: '2026-12-08T12:00:00.000Z',
  filters: { from: new Date(0), to: new Date(1) },
  kpis: [
    { key: 'sent', label: 'Enviados', value: 1234, format: 'int' },
    kpi('a', 1),
    kpi('b', 2),
    kpi('c', 3),
    kpi('d', 4),
  ],
  columns: [
    { key: 'name', label: 'Campanha', format: 'text' },
    { key: 'sent', label: 'Enviados', format: 'int' },
  ],
  rows: [
    { campaignId: 'a', name: 'Alfa', sent: 10 },
    { campaignId: 'b', name: 'Beta', sent: 30 },
    { campaignId: null, name: 'Total', sent: 40, isTotal: true },
  ],
  series: [
    {
      key: 'trend',
      label: 'Tendência',
      format: 'int',
      points: [{ label: 'jan', value: 1 }],
    },
  ],
}

const names = () =>
  Array.from(document.querySelectorAll('tbody tr td:first-child')).map(
    (cell) => cell.textContent,
  )

describe('ReportResultView', () => {
  it('shows a summary strip of at most four totals and no charts', () => {
    render(<ReportResultView result={RESULT} slug='acme' />)
    const strip = screen.getByLabelText('Resumo')
    expect(within(strip).getAllByText(/^(Enviados|KPI )/)).toHaveLength(4)
    expect(within(strip).getByText('1.234')).toBeTruthy()
    expect(screen.queryByText('KPI d')).toBeNull()
    expect(screen.queryByText('Tendência')).toBeNull()
  })

  it('shows drill-down links and the total row', () => {
    render(<ReportResultView result={RESULT} slug='acme' />)
    expect(screen.getByText('Alfa').closest('a')?.getAttribute('href')).toBe(
      '/acme/crm/campaigns/a',
    )
    const footer = document.querySelector('tfoot') as HTMLElement
    expect(within(footer).getByText('Total')).toBeTruthy()
  })

  it('sorts by a column, numbers descending first, and flips', () => {
    render(<ReportResultView result={RESULT} slug='acme' />)
    const header = () =>
      within(screen.getByRole('table')).getByRole('button', {
        name: /Enviados/,
      })
    expect(names()).toEqual(['Alfa', 'Beta'])
    fireEvent.click(header())
    expect(names()).toEqual(['Beta', 'Alfa'])
    fireEvent.click(header())
    expect(names()).toEqual(['Alfa', 'Beta'])
  })

  it('paginates long result sets', () => {
    const rows = Array.from({ length: 30 }, (_, index) => ({
      campaignId: `c${index}`,
      name: `Campanha ${String(index).padStart(2, '0')}`,
      sent: index,
    }))
    render(<ReportResultView result={{ ...RESULT, rows }} slug='acme' />)
    expect(names()).toHaveLength(25)
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }))
    expect(names()).toHaveLength(5)
  })

  it('shows an empty state without rows', () => {
    render(<ReportResultView result={{ ...RESULT, rows: [] }} slug='acme' />)
    expect(screen.getByText(/Nenhum dado/)).toBeTruthy()
  })
})

describe('sortRows()', () => {
  it('puts empty values last whatever the direction', () => {
    const rows = [{ v: null }, { v: 2 }, { v: 1 }]
    expect(sortRows(rows, { key: 'v', direction: 'asc' })).toEqual([
      { v: 1 },
      { v: 2 },
      { v: null },
    ])
    expect(sortRows(rows, { key: 'v', direction: 'desc' })).toEqual([
      { v: 2 },
      { v: 1 },
      { v: null },
    ])
  })
})
