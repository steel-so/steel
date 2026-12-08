import { render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  ReportKpisBlock,
  ReportSeriesBlock,
} from '@/app/_components/crm/dashboard/sales/report-blocks'
import { SalesWidget } from '@/app/_components/crm/dashboard/sales/sales-widget'
import { salesMetricsQuery } from '@/app/_components/crm/dashboard/sales/use-sales-metric'
import { mockFetch } from '@/src/__tests__/component-utils'
import type { SalesMetricOf } from '@/src/schemas/crm-sales-metrics.schema'

const WINDOW = {
  report: 'campaigns' as const,
  title: 'Campanhas',
  from: '2026-09-15T03:00:00.000Z',
  to: '2026-10-15T02:59:59.999Z',
}

function kpis(
  overrides: Partial<SalesMetricOf<'report-kpis'>> = {},
): SalesMetricOf<'report-kpis'> {
  return {
    kind: 'report-kpis',
    ...WINDOW,
    kpis: [
      {
        key: 'sent',
        label: 'Enviados',
        value: 1200,
        format: 'int',
        hint: null,
      },
      {
        key: 'conversionLeads',
        label: 'Conversão (vendas/leads)',
        value: 0.25,
        format: 'percent',
        hint: 'vendas ÷ leads',
      },
      {
        key: 'revenue',
        label: 'Receita',
        value: 18_400,
        format: 'currency',
        hint: null,
      },
      {
        key: 'responseTime',
        label: 'Resposta',
        value: null,
        format: 'duration',
        hint: null,
      },
    ],
    ...overrides,
  }
}

function series(
  overrides: Partial<SalesMetricOf<'report-series'>> = {},
): SalesMetricOf<'report-series'> {
  return {
    kind: 'report-series',
    ...WINDOW,
    series: {
      key: 'funnel',
      label: 'Funil das campanhas',
      format: 'int',
      points: [
        { label: 'Enviados', value: 200 },
        { label: 'Leads', value: 50 },
      ],
    },
    ...overrides,
  }
}

describe('<ReportKpisBlock />', () => {
  it('formats each KPI by its format, percent as a 0-1 ratio', () => {
    render(<ReportKpisBlock metric={kpis()} />)

    const value = (key: string) =>
      within(screen.getByTestId(`report-kpi-${key}`)).getAllByText(/./)[1]
        .textContent
    expect(value('sent')).toBe('1.200')
    expect(value('conversionLeads')).toMatch(/^25,0\s?%$/)
    expect(value('revenue')).toMatch(/^R\$\s?18\.400,00$/)
    expect(value('responseTime')).toBe('—')
    expect(screen.getByTestId('report-kpi-conversionLeads').title).toBe(
      'vendas ÷ leads',
    )
  })

  it('asks for indicators when none is chosen', () => {
    render(<ReportKpisBlock metric={kpis({ kpis: [] })} />)
    expect(screen.getByText('Nenhum indicador escolhido')).toBeTruthy()
  })
})

describe('<ReportSeriesBlock />', () => {
  it('draws one bar per point, scaled to the largest', () => {
    render(<ReportSeriesBlock metric={series()} />)

    const items = within(
      screen.getByRole('list', { name: 'Funil das campanhas' }),
    ).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0].textContent).toContain('Enviados')
    expect(items[0].textContent).toContain('200')
    const bars = items.map(
      (item) => (item.querySelector('.bg-primary') as HTMLElement).style.width,
    )
    expect(bars).toEqual(['100%', '25%'])
  })

  it('shows an empty state without data or series', () => {
    const { rerender } = render(
      <ReportSeriesBlock metric={series({ series: null })} />,
    )
    expect(screen.getByText('Sem dados no período')).toBeTruthy()

    rerender(
      <ReportSeriesBlock
        metric={series({
          series: { key: 'funnel', label: 'F', format: 'int', points: [] },
        })}
      />,
    )
    expect(screen.getByText('Sem dados no período')).toBeTruthy()
  })
})

describe('report widgets', () => {
  it('sends the report config in the metric query', () => {
    const query = new URLSearchParams(
      salesMetricsQuery({
        kind: 'report-kpis',
        period: 'month',
        stalledDays: 14,
        report: 'sales-performance',
        metrics: ['salesCount', 'totalRevenue'],
        series: 'funnel',
        reportPeriod: '90d',
      }),
    )
    expect(query.get('kind')).toBe('report-kpis')
    expect(query.get('report')).toBe('sales-performance')
    expect(query.get('metrics')).toBe('salesCount,totalRevenue')
    expect(query.get('series')).toBe('funnel')
    expect(query.get('reportPeriod')).toBe('90d')
  })

  it('renders a report-kpis widget from the sales-metrics endpoint', async () => {
    mockFetch([{ match: '/crm/sales-metrics', data: kpis() }])
    render(
      <SalesWidget
        workspaceId='ws1'
        widgetId='w1'
        config={{ kind: 'report-kpis', report: 'campaigns' }}
      />,
    )
    await waitFor(() =>
      expect(screen.getByTestId('report-kpi-sent')).toBeTruthy(),
    )
  })

  it('renders a report-series widget', async () => {
    mockFetch([{ match: '/crm/sales-metrics', data: series() }])
    render(
      <SalesWidget
        workspaceId='ws1'
        widgetId='w1'
        config={{ kind: 'report-series', series: 'funnel' }}
      />,
    )
    await waitFor(() =>
      expect(
        screen.getByRole('list', { name: 'Funil das campanhas' }),
      ).toBeTruthy(),
    )
  })
})
