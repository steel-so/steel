'use client'

import { formatReportValue } from '@/src/lib/crm-reports/format'
import type { SalesMetricOf } from '@/src/schemas/crm-sales-metrics.schema'
import { fluid, SalesEmpty, Shell } from './sales-blocks'

/*
 * Report-backed blocks of the dashboard kit: the numbers CRM > Relatórios
 * computes, drawn as KPI cards and bars. Percent values arrive as ratios
 * (0-1) and are formatted by the report formatter.
 */

export function ReportKpisBlock({
  metric,
}: {
  metric: SalesMetricOf<'report-kpis'>
}) {
  if (metric.kpis.length === 0) {
    return (
      <SalesEmpty
        title='Nenhum indicador escolhido'
        hint='Edite o widget e marque os indicadores do relatório.'
      />
    )
  }

  return (
    <Shell className='justify-center px-1'>
      <ul
        aria-label={metric.title}
        className='grid h-full min-h-0 grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] content-center gap-2'
      >
        {metric.kpis.map((kpi) => (
          <li
            key={kpi.key}
            data-testid={`report-kpi-${kpi.key}`}
            title={kpi.hint ?? undefined}
            className='min-w-0 rounded-lg border border-border/70 bg-card px-3 py-2'
          >
            <p
              className='truncate text-muted-foreground'
              style={fluid(0.7, 3.6, 1.3)}
            >
              {kpi.label}
            </p>
            <p
              className='truncate font-semibold tabular-nums leading-tight'
              style={fluid(1.1, 7, 3)}
            >
              {formatReportValue(kpi.value, kpi.format)}
            </p>
          </li>
        ))}
      </ul>
    </Shell>
  )
}

export function ReportSeriesBlock({
  metric,
}: {
  metric: SalesMetricOf<'report-series'>
}) {
  const series = metric.series
  if (!series || series.points.length === 0) {
    return (
      <SalesEmpty
        title='Sem dados no período'
        hint='Ajuste o período ou escolha outra série no widget.'
      />
    )
  }

  const max = Math.max(...series.points.map((point) => point.value), 0)

  return (
    <Shell className='gap-2 px-1'>
      <p
        className='truncate font-medium text-muted-foreground'
        style={fluid(0.75, 4, 1.4)}
      >
        {series.label}
      </p>
      <ol
        aria-label={series.label}
        className='min-h-0 flex-1 space-y-2 overflow-y-auto'
      >
        {series.points.map((point) => {
          const width = max > 0 ? Math.max((point.value / max) * 100, 2) : 0
          return (
            <li key={point.label} className='space-y-1'>
              <div
                className='flex items-baseline justify-between gap-3'
                style={fluid(0.72, 4, 1.4)}
              >
                <span className='truncate font-medium'>{point.label}</span>
                <span className='shrink-0 text-muted-foreground tabular-nums'>
                  {formatReportValue(point.value, series.format)}
                </span>
              </div>
              <div className='h-2 overflow-hidden rounded-full bg-muted'>
                <div
                  className='h-full rounded-full bg-primary'
                  style={{ width: `${width}%` }}
                />
              </div>
            </li>
          )
        })}
      </ol>
    </Shell>
  )
}
