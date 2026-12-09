import { describe, expect, it } from 'vitest'
import { widgetTitle } from '@/app/_components/crm/dashboard/widget-title'
import type { CrmDashboardWidgetDTO } from '@/types/crm-dashboard'

function widget(
  type: CrmDashboardWidgetDTO['type'],
  config: Record<string, unknown>,
): CrmDashboardWidgetDTO {
  return {
    id: 'w1',
    dashboardId: 'd1',
    type,
    x: 0,
    y: 0,
    w: 4,
    h: 4,
    page: 0,
    config,
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
  }
}

describe('widgetTitle', () => {
  it('prefers the title the user typed', () => {
    expect(
      widgetTitle(
        widget('CHART', {
          title: '  Fila de hoje ',
          chartType: 'pie',
          source: 'whatsapp-conversations',
        }),
      ),
    ).toBe('Fila de hoje')
  })

  it('names a number after its axis label, or after the source', () => {
    expect(
      widgetTitle(
        widget('CHART', {
          chartType: 'aggregate',
          source: 'whatsapp-conversations',
          xAxisName: 'Conversas abertas',
        }),
      ),
    ).toBe('Conversas abertas')
    expect(
      widgetTitle(
        widget('CHART', {
          chartType: 'aggregate',
          source: 'whatsapp-broadcasts',
        }),
      ),
    ).toBe('Transmissões do WhatsApp')
  })

  it('says what a chart measures and by which axis', () => {
    expect(
      widgetTitle(
        widget('CHART', {
          chartType: 'horizontal',
          source: 'whatsapp-conversations',
          xField: 'assignedUserId',
          xAxisName: 'Atendente',
          yAxisName: 'Conversas',
        }),
      ),
    ).toBe('Conversas por atendente')
    expect(
      widgetTitle(
        widget('CHART', {
          chartType: 'pie',
          source: 'whatsapp-conversations',
          xField: 'status',
        }),
      ),
    ).toBe('Conversas do WhatsApp por status')
  })

  it('names a table after its source', () => {
    expect(widgetTitle(widget('VIEW', { source: 'whatsapp-broadcasts' }))).toBe(
      'Transmissões do WhatsApp',
    )
  })

  it('falls back to the type name only when nothing else is known', () => {
    expect(widgetTitle(widget('CHART', {}))).toBe('Gráfico')
    expect(widgetTitle(widget('VIEW', {}))).toBe('Tabela')
  })
})
