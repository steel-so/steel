'use client'

import type * as React from 'react'
import {
  SALES_KIND_META,
  SALES_PERIOD_LABELS,
  salesKindMeta,
} from '@/app/_components/crm/dashboard/widget-meta'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { useDashboardLookups } from '@/src/hooks/use-crm-dashboard-tv'
import {
  REPORT_BLOCK_REPORT_LABELS,
  REPORT_KPI_OPTIONS,
  REPORT_SERIES_OPTIONS,
} from '@/src/lib/crm-dashboard-reports/catalog'
import { REPORT_PERIOD_PRESETS } from '@/src/lib/crm-reports/filters'
import {
  REPORT_WIDGET_DEFAULT_PERIOD,
  REPORT_WIDGET_REPORTS,
  type ReportWidgetReport,
  SALES_DEFAULT_STALLED_DAYS,
  SALES_PERIODS,
  type SalesConfig,
  type SalesKind,
  type SalesPeriod,
} from '@/src/schemas/crm-sales-metrics.schema'

const ALL_PIPELINES = '__all__'

/** Config inicial de um widget de Vendas do tipo `kind`. */
export function defaultSalesConfig(kind: SalesKind = 'goal'): SalesConfig {
  const meta = salesKindMeta(kind)
  return {
    kind,
    title: meta.label,
    period: 'month',
    stalledDays: SALES_DEFAULT_STALLED_DAYS,
    ...(meta.uses.limit ? { limit: meta.uses.limit } : {}),
    ...(meta.uses.report
      ? {
          report: 'campaigns' as const,
          reportPeriod: REPORT_WIDGET_DEFAULT_PERIOD,
          ...(meta.uses.report === 'series' ? { series: 'funnel' } : {}),
        }
      : {}),
  }
}

function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <div className='space-y-1.5'>
      <span className='block text-sm'>{label}</span>
      {children}
      {hint ? <p className='text-muted-foreground text-xs'>{hint}</p> : null}
    </div>
  )
}

/**
 * Painel de configuração do widget "Vendas": escolhe a métrica do kit e
 * os poucos ajustes que ela usa (período, pipeline, dias parado, linhas).
 */
export function SalesEditor({
  config,
  onChange,
  workspaceId,
}: {
  config: SalesConfig
  onChange: (config: Record<string, unknown>) => void
  workspaceId: string
}) {
  const meta = salesKindMeta(config.kind)
  const lookups = useDashboardLookups(meta.uses.pipeline ? workspaceId : null)
  const pipelines = lookups?.pipelines ?? []

  function pickKind(kind: SalesKind) {
    const previousDefault = salesKindMeta(config.kind).label
    const next = defaultSalesConfig(kind)
    // Mantém um título digitado à mão; troca o título padrão pelo do novo tipo.
    const title =
      config.title && config.title !== previousDefault
        ? config.title
        : next.title
    onChange({ ...next, title })
  }

  return (
    <div className='space-y-5'>
      <div className='space-y-2'>
        <h3 className='font-semibold text-muted-foreground text-xs uppercase tracking-wide'>
          Métrica
        </h3>
        <div className='grid grid-cols-2 gap-2'>
          {SALES_KIND_META.map((item) => (
            <button
              key={item.kind}
              type='button'
              aria-pressed={item.kind === config.kind}
              onClick={() => pickKind(item.kind)}
              className={cn(
                'flex flex-col items-start gap-1 rounded-lg border p-2.5 text-left transition-colors',
                item.kind === config.kind
                  ? 'border-primary bg-primary/5'
                  : 'border-border/70 bg-card/60 hover:border-border hover:bg-accent',
              )}
            >
              <span className='font-medium text-sm'>{item.label}</span>
              <span className='text-muted-foreground text-xs leading-snug'>
                {item.description}
              </span>
            </button>
          ))}
        </div>
      </div>

      <Field label='Título'>
        <Input
          value={config.title ?? ''}
          maxLength={120}
          placeholder={meta.label}
          onChange={(e) => onChange({ ...config, title: e.target.value })}
        />
      </Field>

      {meta.uses.period ? (
        <Field label='Período'>
          <Select
            value={config.period}
            onValueChange={(value) =>
              onChange({ ...config, period: value as SalesPeriod })
            }
          >
            <SelectTrigger className='w-full' aria-label='Período'>
              <span>{SALES_PERIOD_LABELS[config.period]}</span>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {SALES_PERIODS.map((period) => (
                <SelectItem key={period} value={period}>
                  {SALES_PERIOD_LABELS[period]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ) : null}

      {meta.uses.pipeline ? (
        <Field
          label='Pipeline'
          hint={
            config.kind === 'pipeline'
              ? 'Sem escolha, usa o pipeline padrão.'
              : 'Sem escolha, considera todos os pipelines.'
          }
        >
          <Select
            value={config.pipelineId ?? ALL_PIPELINES}
            onValueChange={(value) =>
              onChange({
                ...config,
                pipelineId:
                  value === ALL_PIPELINES ? undefined : (value as string),
              })
            }
          >
            <SelectTrigger className='w-full' aria-label='Pipeline'>
              <span>
                {pipelines.find((p) => p.id === config.pipelineId)?.name ??
                  (config.kind === 'pipeline' ? 'Pipeline padrão' : 'Todos')}
              </span>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectItem value={ALL_PIPELINES}>
                {config.kind === 'pipeline' ? 'Pipeline padrão' : 'Todos'}
              </SelectItem>
              {pipelines.map((pipeline) => (
                <SelectItem key={pipeline.id} value={pipeline.id}>
                  {pipeline.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ) : null}

      {meta.uses.stalledDays ? (
        <Field
          label='Parado há (dias)'
          hint='Sem atividade (nota, tarefa, edição) há pelo menos estes dias.'
        >
          <Input
            type='number'
            min={1}
            max={365}
            value={config.stalledDays}
            onChange={(e) => {
              const days = Number.parseInt(e.target.value, 10)
              onChange({
                ...config,
                stalledDays: Number.isFinite(days)
                  ? Math.min(365, Math.max(1, days))
                  : SALES_DEFAULT_STALLED_DAYS,
              })
            }}
          />
        </Field>
      ) : null}

      {meta.uses.report ? (
        <ReportFields config={config} onChange={onChange} />
      ) : null}

      {meta.uses.limit ? (
        <Field label='Linhas exibidas' hint='Na TV, menos linhas leem melhor.'>
          <Input
            type='number'
            min={1}
            max={20}
            value={config.limit ?? meta.uses.limit}
            onChange={(e) => {
              const limit = Number.parseInt(e.target.value, 10)
              onChange({
                ...config,
                limit: Number.isFinite(limit)
                  ? Math.min(20, Math.max(1, limit))
                  : meta.uses.limit,
              })
            }}
          />
        </Field>
      ) : null}
    </div>
  )
}

/** Relatório, período e indicadores (ou série) dos blocos de relatório. */
function ReportFields({
  config,
  onChange,
}: {
  config: SalesConfig
  onChange: (config: Record<string, unknown>) => void
}) {
  const report: ReportWidgetReport = config.report ?? 'campaigns'
  const period = config.reportPeriod ?? REPORT_WIDGET_DEFAULT_PERIOD
  const kpiOptions = REPORT_KPI_OPTIONS[report]
  const seriesOptions = REPORT_SERIES_OPTIONS[report]
  const chosen = config.metrics ?? kpiOptions.map((option) => option.key)

  function pickReport(next: ReportWidgetReport) {
    onChange({
      ...config,
      report: next,
      metrics: undefined,
      series: config.kind === 'report-series' ? 'funnel' : undefined,
    })
  }

  function toggleMetric(key: string, checked: boolean) {
    const next = kpiOptions
      .map((option) => option.key)
      .filter((optionKey) =>
        optionKey === key ? checked : chosen.includes(optionKey),
      )
    onChange({ ...config, metrics: next })
  }

  return (
    <>
      <Field label='Relatório'>
        <Select
          value={report}
          onValueChange={(value) => pickReport(value as ReportWidgetReport)}
        >
          <SelectTrigger className='w-full' aria-label='Relatório'>
            <span>{REPORT_BLOCK_REPORT_LABELS[report]}</span>
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {REPORT_WIDGET_REPORTS.map((item) => (
              <SelectItem key={item} value={item}>
                {REPORT_BLOCK_REPORT_LABELS[item]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field label='Período'>
        <Select
          value={period}
          onValueChange={(value) =>
            onChange({
              ...config,
              reportPeriod: value as NonNullable<SalesConfig['reportPeriod']>,
            })
          }
        >
          <SelectTrigger className='w-full' aria-label='Período do relatório'>
            <span>
              {REPORT_PERIOD_PRESETS.find((preset) => preset.id === period)
                ?.label ?? period}
            </span>
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {REPORT_PERIOD_PRESETS.map((preset) => (
              <SelectItem key={preset.id} value={preset.id}>
                {preset.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      {config.kind === 'report-kpis' ? (
        <Field label='Indicadores'>
          <ul className='space-y-1.5'>
            {kpiOptions.map((option) => (
              <li key={option.key}>
                <Label
                  htmlFor={`report-kpi-${option.key}`}
                  className='font-normal'
                >
                  <Checkbox
                    id={`report-kpi-${option.key}`}
                    checked={chosen.includes(option.key)}
                    onCheckedChange={(checked) =>
                      toggleMetric(option.key, checked === true)
                    }
                  />
                  {option.label}
                </Label>
              </li>
            ))}
          </ul>
        </Field>
      ) : (
        <Field label='Série'>
          <Select
            value={config.series ?? seriesOptions[0].key}
            onValueChange={(value) =>
              onChange({ ...config, series: value as string })
            }
          >
            <SelectTrigger className='w-full' aria-label='Série'>
              <span>
                {seriesOptions.find((option) => option.key === config.series)
                  ?.label ?? seriesOptions[0].label}
              </span>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {seriesOptions.map((option) => (
                <SelectItem key={option.key} value={option.key}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
    </>
  )
}
