import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  ChartLegend,
  ChartTooltip,
  legendItemsOf,
} from '@/app/_components/crm/dashboard/widgets/chart-parts'

const palette = ['#111', '#222']
const on = { legend: true, yAxisName: '' }

describe('legendItemsOf', () => {
  it('gives each series its palette color, cycling when there are more', () => {
    const items = legendItemsOf(['A', 'B', 'C'], palette, on)
    expect(items.map((item) => item.color)).toEqual(['#111', '#222', '#111'])
  })

  it('never emits an empty label', () => {
    expect(legendItemsOf(['', 'B'], palette, on)[0].label).toBe('Sem valor')
    expect(legendItemsOf(['—', 'B'], palette, on)[0].label).toBe('Sem valor')
  })

  it('hides the legend for the lone default series or the metric name', () => {
    expect(legendItemsOf(['Total'], palette, on)).toEqual([])
    expect(
      legendItemsOf(['Chamados'], palette, { ...on, yAxisName: 'Chamados' }),
    ).toEqual([])
  })

  it('keeps a lone descriptive series visible', () => {
    expect(legendItemsOf(['Sem origem'], palette, on)).toHaveLength(1)
  })

  it('hides everything when the legend is off', () => {
    expect(
      legendItemsOf(['A', 'B'], palette, { ...on, legend: false }),
    ).toEqual([])
  })
})

describe('<ChartLegend />', () => {
  it('renders nothing without items', () => {
    render(<ChartLegend items={[]} />)
    expect(screen.queryByTestId('chart-legend')).toBeNull()
  })

  it('lists the names, with a title for truncated ones', () => {
    const long = 'Indicação de um parceiro comercial muito longo'
    render(
      <ChartLegend
        items={[
          { label: 'Site', color: '#111' },
          { label: long, color: '#222' },
        ]}
      />,
    )
    const legend = screen.getByTestId('chart-legend')
    expect(within(legend).getAllByRole('listitem')).toHaveLength(2)
    expect(within(legend).getByText('Site')).toBeTruthy()
    expect(within(legend).getByTitle(long)).toBeTruthy()
    expect(legend.className).toContain('flex-wrap')
  })
})

describe('<ChartTooltip />', () => {
  it('renders in a portal on the body, outside the chart container', () => {
    const { container } = render(
      <ChartTooltip title='21 de dez.' label='Site' value='4' />,
    )
    const tooltip = screen.getByTestId('chart-tooltip')
    expect(container.contains(tooltip)).toBe(false)
    expect(document.body.contains(tooltip)).toBe(true)
    expect(tooltip.className).toContain('fixed')
    expect(within(tooltip).getByText('21 de dez.')).toBeTruthy()
    expect(within(tooltip).getByText('4')).toBeTruthy()
  })
})
