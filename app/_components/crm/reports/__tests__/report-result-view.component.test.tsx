import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ReportResult } from '@/src/lib/crm-reports/types'
import { ReportResultView, sortReportRows } from '../report-result-view'

const RESULT: ReportResult = {
  id: 'campaigns',
  title: 'Campanhas',
  generatedAt: '2026-12-08T12:00:00.000Z',
  filters: { from: new Date(0), to: new Date(1) },
  kpis: [{ key: 'sent', label: 'Enviados', value: 1234, format: 'int' }],
  columns: [
    { key: 'name', label: 'Campanha', format: 'text' },
    { key: 'sent', label: 'Enviados', format: 'int' },
  ],
  rows: [
    { campaignId: 'a', name: 'Alfa', sent: 10 },
    { campaignId: 'b', name: 'Beta', sent: 30 },
    { campaignId: null, name: 'Total', sent: 40, isTotal: true },
  ],
}

describe('ReportResultView', () => {
  it('shows KPIs, drill-down links and the total row', () => {
    render(<ReportResultView result={RESULT} slug='acme' />)
    expect(screen.getByText('1.234')).toBeTruthy()
    expect(screen.getByText('Alfa').closest('a')?.getAttribute('href')).toBe(
      '/acme/crm/campaigns/a',
    )
    const footer = document.querySelector('tfoot') as HTMLElement
    expect(within(footer).getByText('Total')).toBeTruthy()
  })

  it('sorts by a column, toggling direction and then clearing', () => {
    render(<ReportResultView result={RESULT} slug='acme' />)
    const names = () =>
      Array.from(document.querySelectorAll('tbody tr td:first-child')).map(
        (cell) => cell.textContent,
      )
    const header = () => screen.getByRole('button', { name: /Enviados/ })
    expect(names()).toEqual(['Alfa', 'Beta'])
    fireEvent.click(header())
    expect(names()).toEqual(['Alfa', 'Beta'])
    fireEvent.click(header())
    expect(names()).toEqual(['Beta', 'Alfa'])
    fireEvent.click(header())
    expect(names()).toEqual(['Alfa', 'Beta'])
  })

  it('shows an empty state without rows', () => {
    render(<ReportResultView result={{ ...RESULT, rows: [] }} slug='acme' />)
    expect(screen.getByText(/Nenhum dado/)).toBeTruthy()
  })
})

describe('sortReportRows()', () => {
  it('puts empty values last whatever the direction', () => {
    const rows = [{ v: null }, { v: 2 }, { v: 1 }]
    expect(sortReportRows(rows, { key: 'v', direction: 'asc' })).toEqual([
      { v: 1 },
      { v: 2 },
      { v: null },
    ])
    expect(sortReportRows(rows, { key: 'v', direction: 'desc' })).toEqual([
      { v: 2 },
      { v: 1 },
      { v: null },
    ])
  })
})
