import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { compactLayout } from '@/app/_components/crm/dashboard/compact-layout'
import {
  calculatedTrend,
  calculatedValue,
  operandValue,
  type Row,
} from '@/app/_components/crm/dashboard/widget-data'
import {
  CalculatedFields,
  defaultCalculatedConfig,
} from '@/app/_components/crm/dashboard/widget-panel'
import { widgetTitle } from '@/app/_components/crm/dashboard/widget-title'
import {
  CalculatedTile,
  ChartWidget,
} from '@/app/_components/crm/dashboard/widgets/chart-widget'
import {
  type CalculatedConfig,
  CalculatedConfigSchema,
  ChartConfigSchema,
} from '@/src/schemas/crm-dashboard.schema'
import type { CrmDashboardWidgetDTO } from '@/types/crm-dashboard'

const NOW = new Date(2026, 11, 15, 12, 0, 0)
const at = (day: number, month = 11) =>
  new Date(2026, month, day, 10, 0, 0).toISOString()

const leads: Row[] = [
  {
    id: '1',
    closeResult: 'WON',
    createdAt: at(2),
    closedAt: at(5),
    value: 100,
  },
  {
    id: '2',
    closeResult: 'WON',
    createdAt: at(3),
    closedAt: at(10),
    value: 300,
  },
  {
    id: '3',
    closeResult: 'LOST',
    createdAt: at(3),
    closedAt: at(4),
    value: 50,
  },
  { id: '4', closeResult: null, createdAt: at(12), closedAt: null, value: 10 },
  {
    id: '5',
    closeResult: 'WON',
    createdAt: at(20, 9),
    closedAt: at(25, 9),
    value: 5,
  },
]

const conversion: CalculatedConfig = CalculatedConfigSchema.parse({
  operation: 'divide',
  format: 'percent',
  a: {
    kind: 'metric',
    source: 'leads',
    filters: [{ field: 'closeResult', operator: 'equals', value: 'WON' }],
    period: 'month',
    periodField: 'closedAt',
  },
  b: { kind: 'metric', source: 'leads', period: 'month' },
})

describe('calculatedValue', () => {
  it('computes the conversion rate: won by closedAt over created in the month', () => {
    expect(calculatedValue(conversion, leads, leads, NOW)).toBe(2 / 4)
  })

  it('divides a manual amount by a count (cost per lead)', () => {
    const config = CalculatedConfigSchema.parse({
      a: { kind: 'manual', value: 5000 },
      b: { kind: 'metric', source: 'leads', period: 'month' },
    })
    expect(calculatedValue(config, [], leads, NOW)).toBe(1250)
  })

  it('divides a manual amount by the won leads (cost per sale)', () => {
    const config = CalculatedConfigSchema.parse({
      a: { kind: 'manual', value: 900 },
      b: {
        kind: 'metric',
        source: 'leads',
        filters: [{ field: 'closeResult', operator: 'equals', value: 'WON' }],
      },
    })
    expect(calculatedValue(config, [], leads, NOW)).toBe(300)
  })

  it('has no result when B is zero', () => {
    const config = CalculatedConfigSchema.parse({
      a: { kind: 'manual', value: 10 },
      b: { kind: 'metric', source: 'leads' },
    })
    expect(calculatedValue(config, [], [], NOW)).toBeNull()
  })

  it('sums a field with the sum aggregation', () => {
    expect(
      operandValue(
        {
          kind: 'metric',
          source: 'leads',
          aggregation: 'sum',
          field: 'value',
          filters: [],
        },
        leads,
        NOW,
      ),
    ).toBe(465)
  })
})

describe('calculatedTrend', () => {
  it('applies the operation bucket by bucket on each date field', () => {
    const config = CalculatedConfigSchema.parse({
      ...conversion,
      trend: 'month',
      a: { ...conversion.a, period: undefined },
      b: { ...conversion.b, period: undefined },
    })
    const points = calculatedTrend(config, leads, leads, NOW)
    expect(points.map((p) => p.key)).toEqual(['2026-10-01', '2026-12-01'])
    expect(points.map((p) => p.value)).toEqual([1, 0.5])
  })

  it('has no series without a trend or without a measured operand', () => {
    expect(calculatedTrend(conversion, leads, leads, NOW)).toEqual([])
    const manual = CalculatedConfigSchema.parse({
      trend: 'day',
      a: { kind: 'manual', value: 1 },
      b: { kind: 'manual', value: 2 },
    })
    expect(calculatedTrend(manual, [], [], NOW)).toEqual([])
  })
})

describe('CalculatedConfigSchema', () => {
  it('requires both operands and rejects unknown keys', () => {
    expect(
      CalculatedConfigSchema.safeParse({
        a: { kind: 'manual', value: 1 },
      }).success,
    ).toBe(false)
    expect(
      CalculatedConfigSchema.safeParse({
        a: { kind: 'manual', value: 1 },
        b: { kind: 'manual', value: 2, extra: true },
      }).success,
    ).toBe(false)
  })

  it('needs the calculated config on a calculated chart', () => {
    expect(
      ChartConfigSchema.safeParse({ chartType: 'calculated' }).success,
    ).toBe(false)
    const ok = ChartConfigSchema.safeParse({
      chartType: 'calculated',
      calculated: defaultCalculatedConfig('leads'),
    })
    expect(ok.success).toBe(true)
  })
})

describe('widgetTitle and compactLayout', () => {
  const widget = (config: Record<string, unknown>): CrmDashboardWidgetDTO => ({
    id: 'w1',
    dashboardId: 'd1',
    type: 'CHART',
    x: 0,
    y: 0,
    w: 4,
    h: 4,
    page: 0,
    config,
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
  })

  it('falls back to "Indicador calculado"', () => {
    expect(widgetTitle(widget({ chartType: 'calculated' }))).toBe(
      'Indicador calculado',
    )
    expect(
      widgetTitle(widget({ chartType: 'calculated', title: 'Conversão' })),
    ).toBe('Conversão')
  })

  it('lays the number out as a KPI on phones', () => {
    const [item] = compactLayout([
      { ...widget({ chartType: 'calculated' }), h: 6 },
    ])
    expect(item.h).toBe(4)
  })
})

describe('<CalculatedTile /> and <ChartWidget />', () => {
  const chart = (calculated: Record<string, unknown>, extra = {}) =>
    ChartConfigSchema.parse({ chartType: 'calculated', calculated, ...extra })

  it('shows the text of the indicator', () => {
    render(
      <CalculatedTile
        text='12,5%'
        config={chart({ ...conversion })}
        tv={false}
      />,
    )
    expect(screen.getByTestId('calculated-value').textContent).toBe('12,5%')
  })

  it('renders a manual over manual indicator in reais', () => {
    render(
      <ChartWidget
        workspaceId='ws1'
        config={chart({
          a: { kind: 'manual', value: 5000 },
          b: { kind: 'manual', value: 40 },
          format: 'currency',
        })}
      />,
    )
    expect(
      screen.getByTestId('calculated-value').textContent?.replace(/ /g, ' '),
    ).toBe('R$ 125,00')
  })

  it('says "Sem dados" when B is zero', () => {
    render(
      <ChartWidget
        workspaceId='ws1'
        config={chart({
          a: { kind: 'manual', value: 5000 },
          b: { kind: 'manual', value: 0 },
        })}
      />,
    )
    expect(screen.getByTestId('calculated-value').textContent).toBe('Sem dados')
  })
})

describe('<CalculatedFields />', () => {
  const config = ChartConfigSchema.parse({
    chartType: 'calculated',
    calculated: {
      a: { kind: 'manual', value: 5000 },
      b: { kind: 'metric', source: 'leads' },
    },
  })

  it('edits a manual operand', () => {
    const set = vi.fn()
    render(<CalculatedFields config={config} set={set} basePath='crm' />)
    const a = screen.getByRole('group', { name: 'Operando A' })
    fireEvent.change(within(a).getByLabelText('Valor fixo de A'), {
      target: { value: '7000' },
    })
    expect(set).toHaveBeenCalledWith({
      calculated: expect.objectContaining({
        a: { kind: 'manual', value: 7000 },
      }),
    })
  })

  it('shows the metric pickers only for a measured operand', () => {
    render(<CalculatedFields config={config} set={vi.fn()} basePath='crm' />)
    const a = screen.getByRole('group', { name: 'Operando A' })
    const b = screen.getByRole('group', { name: 'Operando B' })
    expect(within(a).queryByText('Fonte')).toBeNull()
    expect(within(b).getByText('Fonte')).toBeTruthy()
    expect(within(b).getByText('Cálculo do valor')).toBeTruthy()
    expect(screen.getByLabelText('Operação').textContent).toBe('A ÷ B')
  })

  it('stores the number of decimals', () => {
    const set = vi.fn()
    render(<CalculatedFields config={config} set={set} basePath='crm' />)
    fireEvent.change(screen.getByLabelText('Casas decimais'), {
      target: { value: '2' },
    })
    expect(set).toHaveBeenCalledWith({ decimals: 2 })
  })
})
