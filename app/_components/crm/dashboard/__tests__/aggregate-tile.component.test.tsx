import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AggregateTile } from '@/app/_components/crm/dashboard/widgets/chart-widget'
import { ChartConfigSchema } from '@/src/schemas/crm-dashboard.schema'

const config = (input: Record<string, unknown> = {}) =>
  ChartConfigSchema.parse({
    chartType: 'aggregate',
    source: 'whatsapp-attendances',
    color: '#dc2626',
    ...input,
  })

function colorOf(value: number, input: Record<string, unknown>) {
  render(
    <AggregateTile value={value} config={config(input)} changePct={null} />,
  )
  return screen.getByTestId('aggregate-value').style.color
}

describe('<AggregateTile />', () => {
  it('keeps the highlight color on while there is no threshold', () => {
    expect(colorOf(3, {})).not.toBe('')
  })

  it('never highlights a zero, with or without a threshold', () => {
    expect(colorOf(0, {})).toBe('')
  })

  it('highlights only above its threshold', () => {
    expect(colorOf(0, { colorAbove: 15 })).toBe('')
  })

  it('stops at the threshold itself', () => {
    expect(colorOf(15, { colorAbove: 15 })).toBe('')
  })

  it('turns red once the value passes the threshold', () => {
    expect(colorOf(16, { colorAbove: 15 })).not.toBe('')
  })

  it('does not repeat the label the widget header already shows', () => {
    render(
      <AggregateTile
        value={3}
        config={config({ xAxisName: 'Maior espera agora' })}
        changePct={null}
      />,
    )
    expect(screen.queryByText('Maior espera agora')).toBeNull()
  })

  it('adds a caption when the title says something else', () => {
    render(
      <AggregateTile
        value={3}
        config={config({ title: 'Fila', xAxisName: 'Maior espera agora' })}
        changePct={null}
      />,
    )
    expect(screen.getByText('Maior espera agora')).toBeTruthy()
  })
})
