import {
  CHART_SOURCE_LABELS,
  VIEW_SOURCE_FIELDS,
  WIDGET_TYPE_META,
} from '@/app/_components/crm/dashboard/widget-meta'
import type {
  ChartConfig,
  ViewConfig,
} from '@/src/schemas/crm-dashboard.schema'
import type { CrmDashboardWidgetDTO } from '@/types/crm-dashboard'

function typeLabel(type: CrmDashboardWidgetDTO['type']): string {
  return WIDGET_TYPE_META.find((meta) => meta.type === type)?.label ?? type
}

function fieldLabel(
  source: ViewConfig['source'],
  key: string | undefined,
): string | null {
  if (!key) return null
  return (
    VIEW_SOURCE_FIELDS[source]?.find((field) => field.key === key)?.label ??
    null
  )
}

/**
 * O que o gráfico mede, a partir da fonte e dos eixos: "Conversas por
 * atendente", "Tempo médio de resposta por dia", ou o rótulo do número.
 */
function describeChart(config: Partial<ChartConfig>): string | null {
  const source = config.source
  const sourceLabel = source ? CHART_SOURCE_LABELS[source] : undefined
  const xName =
    config.xAxisName?.trim() ||
    (source && source !== 'socials' ? fieldLabel(source, config.xField) : null)
  const measure = config.yAxisName?.trim() || sourceLabel
  if (config.chartType === 'calculated') {
    return config.xAxisName?.trim() || 'Indicador calculado'
  }
  if (config.chartType === 'aggregate') {
    return config.xAxisName?.trim() || sourceLabel || null
  }
  if (!measure) return null
  return xName ? `${measure} por ${xName.toLowerCase()}` : measure
}

function describeWidget(widget: CrmDashboardWidgetDTO): string | null {
  if (widget.type === 'CHART') {
    return describeChart(widget.config as Partial<ChartConfig>)
  }
  if (widget.type === 'VIEW') {
    const source = (widget.config as Partial<ViewConfig>).source
    return source ? (CHART_SOURCE_LABELS[source] ?? null) : null
  }
  return null
}

/**
 * Título do widget (config.title) ou, na falta, o que ele mede: derivado da
 * fonte e dos eixos, e só em último caso o nome do tipo.
 */
export function widgetTitle(widget: CrmDashboardWidgetDTO): string {
  const title = (widget.config as { title?: unknown }).title
  if (typeof title === 'string' && title.trim()) return title.trim()
  return describeWidget(widget) ?? typeLabel(widget.type)
}

/**
 * Tela de um widget: widgets de uma tela que deixou de existir aparecem na
 * última (nada some do painel).
 */
export function pageOfWidget(
  widget: Pick<CrmDashboardWidgetDTO, 'page'>,
  pageCount: number,
): number {
  return Math.min(Math.max(0, widget.page ?? 0), Math.max(0, pageCount - 1))
}
