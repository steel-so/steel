'use client'

import {
  ArrowDown01Icon,
  ArrowUp01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import { ResponsiveBar } from '@nivo/bar'
import { ResponsiveLine } from '@nivo/line'
import { ResponsivePie } from '@nivo/pie'
import * as React from 'react'
import { useDashboardRows } from '@/app/_components/crm/dashboard/use-dashboard-rows'
import {
  aggregateChart,
  aggregateCompare,
  aggregateTotal,
  calculatedTrend,
  calculatedValue,
  durationUnitSeconds,
  emptyValueLabel,
  formatAggregate,
  formatDurationSeconds,
  integerTicks,
  type Row,
  refLabelsOf,
  SINGLE_SERIES,
  withDerivedFields,
} from '@/app/_components/crm/dashboard/widget-data'
import { WidgetError } from '@/app/_components/crm/dashboard/widget-error'
import {
  lookupModuleOf,
  sourceNeedsLookups,
  sourceResource,
} from '@/app/_components/crm/dashboard/widget-meta'
import {
  ChartFrame,
  ChartLegend,
  ChartTooltip,
  legendItemsOf,
} from '@/app/_components/crm/dashboard/widgets/chart-parts'
import { FunnelChart } from '@/app/_components/crm/dashboard/widgets/funnel-chart'
import { SteelIcon } from '@/components/icon/icon'
import { cn } from '@/lib/utils'
import { useDashboardLookups } from '@/src/hooks/use-dashboard-lookups'
import { formatIndicator } from '@/src/lib/calculated-indicator'
import type {
  CalculatedConfig,
  CalculatedOperand,
  ChartConfig,
} from '@/src/schemas/crm-dashboard.schema'

const COLORS = [
  '#6366f1',
  '#22c55e',
  '#f59e0b',
  '#ec4899',
  '#06b6d4',
  '#a855f7',
]

/** Tema nivo que herda a cor do texto do container (claro/escuro). */
function nivoTheme(fontSize: number) {
  return {
    text: { fill: 'currentColor', fontSize },
    axis: {
      ticks: {
        text: { fill: 'currentColor', fontSize },
        line: { stroke: 'transparent' },
      },
      legend: { text: { fill: 'currentColor', fontSize } },
      domain: { line: { stroke: 'currentColor', strokeOpacity: 0.15 } },
    },
    grid: { line: { stroke: 'currentColor', strokeOpacity: 0.08 } },
    legends: { text: { fill: 'currentColor', fontSize } },
    labels: { text: { fontSize, fontWeight: 600 } },
    tooltip: {
      container: {
        background: 'transparent',
        boxShadow: 'none',
        padding: 0,
      },
    },
  } as const
}

const THEME = nivoTheme(11)
const DURATION_TICKS = 4

function Empty({ message }: { message: string }) {
  return (
    <div className='flex h-full items-center justify-center px-3 text-center text-muted-foreground text-sm'>
      {message}
    </div>
  )
}

/**
 * Sem OAuth real por plataforma (ver Fase 13 do plano), o Steel não coleta
 * métricas sociais — a fonte "socials" sempre retorna uma série vazia. O
 * widget fica funcional na UI (não quebra), só sem dado até essa integração
 * existir.
 */
function useChartRows(
  workspaceId: string,
  source: ChartConfig['source'],
  idle = false,
): {
  items: Row[]
  isLoading: boolean
  error: string | null
  reload: () => void
} {
  const path = idle || source === 'socials' ? '' : sourceResource(source)
  const { items, isLoading, error, reload } = useDashboardRows(
    workspaceId,
    path,
  )
  const derived = React.useMemo(
    () => withDerivedFields(source, items),
    [source, items],
  )
  if (source === 'socials') {
    return { items: [], isLoading: false, error: null, reload }
  }
  return { items: derived, isLoading, error, reload }
}

/**
 * Número único (chart "aggregate").
 */
export function AggregateTile({
  value,
  config,
  changePct,
}: {
  value: number
  config: ChartConfig
  changePct: number | null
}) {
  const formatted = formatAggregate(value, config)
  const isDuration = durationUnitSeconds(config) !== null
  const isUp = changePct !== null && changePct >= 0
  // Sem título próprio, o cabeçalho do widget já mostra o rótulo do número.
  const highlight =
    config.color &&
    value > 0 &&
    (config.colorAbove === undefined || value > config.colorAbove)
      ? config.color
      : undefined
  const caption = !config.title ? null : config.xAxisName
  return (
    <div className='flex h-full flex-col items-center justify-center text-muted-foreground'>
      <span
        data-testid='aggregate-value'
        className='whitespace-nowrap font-heading font-semibold text-3xl text-foreground tabular-nums leading-none sm:text-4xl'
        style={highlight ? { color: highlight } : undefined}
      >
        {isDuration ? null : config.prefix}
        {formatted}
        {isDuration ? null : config.suffix}
      </span>
      {caption ? (
        <span className='mt-1 text-xs uppercase tracking-wide'>{caption}</span>
      ) : null}
      {changePct !== null ? (
        <span
          className={cn(
            'mt-1.5 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-medium',
            'text-xs',
            isUp
              ? 'bg-emerald-500/15 text-emerald-500'
              : 'bg-rose-500/15 text-rose-500',
          )}
        >
          <SteelIcon
            icon={isUp ? ArrowUp01Icon : ArrowDown01Icon}
            className='size-3'
          />
          {new Intl.NumberFormat('pt-BR', {
            maximumFractionDigits: 1,
          }).format(Math.abs(changePct))}
          %
        </span>
      ) : null}
    </div>
  )
}

export function ChartWidget(props: {
  workspaceId: string
  config: ChartConfig
}) {
  const { config, workspaceId } = props
  if (config.chartType === 'calculated') {
    return config.calculated ? (
      <CalculatedWidget
        workspaceId={workspaceId}
        config={config}
        calculated={config.calculated}
      />
    ) : (
      <Empty message='Configure os dois operandos do indicador no painel.' />
    )
  }
  return <StandardChartWidget {...props} />
}

/**
 * Número único de um "Indicador calculado": mesmo estilo do `AggregateTile`,
 * com o texto já formatado (número, % ou R$, ou "Sem dados").
 */
export function CalculatedTile({
  text,
  config,
}: {
  text: string
  config: ChartConfig
}) {
  const caption = !config.title ? null : config.xAxisName
  return (
    <div className='flex h-full flex-col items-center justify-center text-muted-foreground'>
      <span
        data-testid='calculated-value'
        className={cn(
          'font-heading font-semibold text-4xl text-foreground tabular-nums leading-none',
        )}
        style={config.color ? { color: config.color } : undefined}
      >
        {text}
      </span>
      {caption ? (
        <span className='mt-1 text-xs uppercase tracking-wide'>{caption}</span>
      ) : null}
    </div>
  )
}

function useOperandRows(workspaceId: string, operand: CalculatedOperand) {
  const source = operand.kind === 'metric' ? operand.source : undefined
  const rows = useChartRows(
    workspaceId,
    source ?? 'companies',
    source === undefined,
  )
  const names = useDashboardLookups(
    !source || !sourceNeedsLookups(source) ? null : workspaceId,
    lookupModuleOf(source ?? 'companies'),
  )
  const labels = React.useMemo(
    () => refLabelsOf(names, source),
    [names, source],
  )
  return { ...rows, labels }
}

function CalculatedWidget({
  workspaceId,
  config,
  calculated,
}: {
  workspaceId: string
  config: ChartConfig
  calculated: CalculatedConfig
}) {
  const a = useOperandRows(workspaceId, calculated.a)
  const b = useOperandRows(workspaceId, calculated.b)
  const labels = React.useMemo(
    () => ({ a: a.labels, b: b.labels }),
    [a.labels, b.labels],
  )
  const value = React.useMemo(
    () => calculatedValue(calculated, a.items, b.items, undefined, labels),
    [calculated, a.items, b.items, labels],
  )
  const trend = React.useMemo(
    () => calculatedTrend(calculated, a.items, b.items, undefined, labels),
    [calculated, a.items, b.items, labels],
  )

  if (a.isLoading || b.isLoading) return <Empty message='Carregando…' />
  const error = a.error ?? b.error
  if (error && a.items.length === 0 && b.items.length === 0) {
    return (
      <WidgetError
        message={error}
        onRetry={() => {
          a.reload()
          b.reload()
        }}
      />
    )
  }

  const format = (n: number | null) =>
    formatIndicator(n, calculated.format, config.decimals)

  if (calculated.trend) {
    const points = trend.filter((point) => point.value !== null)
    if (points.length === 0)
      return <Empty message='Sem dados para os filtros atuais.' />
    return (
      <ChartFrame legend={null}>
        <ResponsiveLine
          data={[
            {
              id: config.title || 'Indicador calculado',
              data: points.map((point) => ({
                x: point.label,
                y: point.value as number,
              })),
            },
          ]}
          margin={{ top: 16, right: 32, bottom: 40, left: 56 }}
          colors={[config.color ?? COLORS[0]]}
          curve='monotoneX'
          pointSize={6}
          pointColor={{ from: 'color' }}
          useMesh
          yScale={{ type: 'linear', min: 'auto', max: 'auto' }}
          axisBottom={{ tickSize: 0, tickPadding: 8 }}
          axisLeft={{
            tickSize: 0,
            tickPadding: 8,
            format: (n) => format(Number(n)),
          }}
          theme={THEME}
          tooltip={({ point }) => (
            <ChartTooltip
              color={point.seriesColor}
              title={String(point.data.xFormatted)}
              label={String(point.seriesId)}
              value={format(Number(point.data.y))}
            />
          )}
        />
      </ChartFrame>
    )
  }

  return <CalculatedTile text={format(value)} config={config} />
}

function StandardChartWidget({
  workspaceId,
  config,
}: {
  workspaceId: string
  config: ChartConfig
}) {
  const { items, isLoading, error, reload } = useChartRows(
    workspaceId,
    config.source,
  )
  const names = useDashboardLookups(
    sourceNeedsLookups(config.source) ? workspaceId : null,
    lookupModuleOf(config.source),
  )
  const labels = React.useMemo(
    () => refLabelsOf(names, config.source),
    [names, config.source],
  )

  const data = React.useMemo(
    () => aggregateChart(items, config, undefined, labels),
    [items, config, labels],
  )
  const total = React.useMemo(
    () => aggregateTotal(items, config, undefined, labels),
    [items, config, labels],
  )
  const compare = React.useMemo(
    () => aggregateCompare(items, config, undefined, labels),
    [items, config, labels],
  )

  if (isLoading) return <Empty message='Carregando…' />
  if (error && items.length === 0) {
    return <WidgetError message={error} onRetry={reload} />
  }

  if (config.source === 'socials' && config.platforms.length === 0) {
    return <Empty message='Selecione ao menos uma rede no painel.' />
  }
  if (config.source === 'socials') {
    return (
      <Empty message='Sem métricas sociais disponíveis (conexão via OAuth ainda não configurada).' />
    )
  }

  /* -------------------------------- aggregate ------------------------------ */
  if (config.chartType === 'aggregate') {
    return (
      <AggregateTile
        value={compare ? compare.current : total}
        config={config}
        changePct={compare?.changePct ?? null}
      />
    )
  }

  if (!config.xField) {
    return (
      <Empty message='Escolha o campo a exibir na customização do gráfico.' />
    )
  }
  if (data.categories.length === 0) {
    return <Empty message='Sem dados para os filtros atuais.' />
  }

  const isHorizontal = config.chartType === 'horizontal'
  const durationUnit = durationUnitSeconds(config)
  const durationTick =
    durationUnit !== null
      ? (value: string | number | Date) =>
          formatDurationSeconds(Number(value) * durationUnit)
      : undefined
  // Contagens não têm meio-ponto: marcas inteiras no eixo de valores.
  const countTicks =
    durationUnit === null &&
    config.yMin === undefined &&
    config.yMax === undefined
      ? integerTicks(data, config.stacked)
      : null
  // Durações são rótulos largos ('1h 40min'): poucas marcas para não se sobreporem.
  const durationTickCount = durationUnit !== null ? DURATION_TICKS : undefined
  const categoryLegend = config.xAxisName || undefined
  const valueLegend = config.yAxisName || undefined
  /** Nome do eixo que fica embaixo/à esquerda (barra horizontal inverte os dois). */
  const bottomAxisName = isHorizontal ? valueLegend : categoryLegend
  const leftAxisName = isHorizontal ? categoryLegend : valueLegend

  /*
   * O espaço embaixo do gráfico é compartilhado por dois elementos
   * empilhados: tick labels do eixo X e o nome do eixo (axisBottom.legend).
   * A legenda de série é HTML fora do SVG (ChartLegend), então não disputa
   * essa margem. O espaço à esquerda é compartilhado por tick labels do eixo
   * Y e o nome do eixo (axisLeft.legend).
   */
  const TICK_SPACE_X = 24
  const AXIS_NAME_SPACE_X = 20
  // Barra horizontal: as categorias (ex.: nomes de agentes) ficam à
  // esquerda — reserva a largura do rótulo mais longo (com teto).
  const longestLabel = data.categories.reduce(
    (max, category) => Math.max(max, category.length),
    0,
  )
  const TICK_SPACE_Y = isHorizontal
    ? Math.min(Math.max(32, longestLabel * 6.5 + 12), 220)
    : 32
  const AXIS_NAME_SPACE_Y = 20

  const bottomMargin = TICK_SPACE_X + (bottomAxisName ? AXIS_NAME_SPACE_X : 0)
  const axisBottomLegendOffset = TICK_SPACE_X + AXIS_NAME_SPACE_X / 2 + 4

  const leftMargin = TICK_SPACE_Y + (leftAxisName ? AXIS_NAME_SPACE_Y : 0)
  const axisLeftLegendOffset = -(TICK_SPACE_Y + AXIS_NAME_SPACE_Y / 2 + 4)

  const seriesName = (series: string) =>
    series === SINGLE_SERIES
      ? config.yAxisName || config.title || series
      : series
  const seriesLegend = legendItemsOf(data.seriesKeys, COLORS, config)

  /* --------------------------------- funnel -------------------------------- */
  if (config.chartType === 'funnel') {
    return (
      <FunnelChart
        steps={data.categories.map((label) => ({
          label,
          value: data.totalOf(label),
        }))}
        config={config}
        palette={COLORS}
      />
    )
  }

  /* ---------------------------------- pie ---------------------------------- */
  if (config.chartType === 'pie') {
    const emptyCategory = emptyValueLabel(config.source, config.xField)
    const pieData = data.categories.map((category) => ({
      id: category === '—' ? emptyCategory : category,
      value: data.totalOf(category),
    }))
    const pieLegend = legendItemsOf(
      pieData.map((slice) => String(slice.id)),
      COLORS,
      { legend: config.legend, yAxisName: '' },
    )
    return (
      <ChartFrame legend={<ChartLegend items={pieLegend} />}>
        <ResponsivePie
          data={pieData}
          margin={{ top: 12, right: 12, bottom: 12, left: 12 }}
          innerRadius={0.5}
          padAngle={1}
          cornerRadius={3}
          colors={COLORS}
          borderWidth={0}
          enableArcLinkLabels={false}
          enableArcLabels={config.dataLabels}
          arcLabelsTextColor='#fff'
          theme={THEME}
          tooltip={({ datum }) => (
            <ChartTooltip
              color={datum.color}
              label={String(datum.label)}
              value={datum.formattedValue}
            />
          )}
        />
      </ChartFrame>
    )
  }

  /* ---------------------------------- line --------------------------------- */
  if (config.chartType === 'line') {
    const lineData = data.seriesKeys.map((series) => ({
      id: series,
      data: data.categories.map((category) => ({
        x: category,
        y: data.valueAt(category, series),
      })),
    }))
    return (
      <ChartFrame legend={<ChartLegend items={seriesLegend} />}>
        <ResponsiveLine
          data={lineData}
          margin={{
            top: 16,
            right: 32,
            bottom: bottomMargin,
            left: leftMargin + 8,
          }}
          colors={COLORS}
          curve='monotoneX'
          enableArea={config.stacked}
          areaOpacity={0.15}
          pointSize={6}
          pointColor={{ from: 'color' }}
          useMesh
          yScale={{
            type: 'linear',
            min: config.yMin ?? (countTicks ? 0 : 'auto'),
            max: config.yMax ?? 'auto',
            stacked: config.stacked,
          }}
          axisBottom={{
            tickSize: 0,
            tickPadding: 8,
            legend: bottomAxisName,
            legendPosition: 'middle',
            legendOffset: axisBottomLegendOffset,
          }}
          axisLeft={{
            tickSize: 0,
            tickPadding: 8,
            legend: leftAxisName,
            legendPosition: 'middle',
            legendOffset: axisLeftLegendOffset,
            format: durationTick,
            tickValues: countTicks ?? durationTickCount,
          }}
          gridYValues={countTicks ?? undefined}
          yFormat={durationTick}
          theme={THEME}
          tooltip={({ point }) => (
            <ChartTooltip
              color={point.seriesColor}
              title={String(point.data.xFormatted)}
              label={seriesName(String(point.seriesId))}
              value={String(point.data.yFormatted)}
            />
          )}
        />
      </ChartFrame>
    )
  }

  /* ------------------------------- bar (v / h) ----------------------------- */
  const barData = data.categories.map((category) => {
    const entry: Record<string, string | number> = { category }
    for (const series of data.seriesKeys) {
      entry[series] = data.valueAt(category, series)
    }
    return entry
  })

  return (
    <ChartFrame legend={<ChartLegend items={seriesLegend} />}>
      <ResponsiveBar
        data={barData}
        keys={data.seriesKeys}
        indexBy='category'
        layout={isHorizontal ? 'horizontal' : 'vertical'}
        groupMode={config.stacked ? 'stacked' : 'grouped'}
        margin={{ top: 12, right: 16, bottom: bottomMargin, left: leftMargin }}
        padding={0.3}
        colors={COLORS}
        borderRadius={3}
        enableLabel={config.dataLabels}
        valueFormat={durationTick}
        valueScale={{
          type: 'linear',
          min: config.yMin ?? 'auto',
          max: config.yMax ?? 'auto',
        }}
        axisBottom={{
          tickSize: 0,
          tickPadding: 8,
          legend: bottomAxisName,
          legendPosition: 'middle',
          legendOffset: axisBottomLegendOffset,
          format: isHorizontal ? durationTick : undefined,
          tickValues: isHorizontal
            ? (countTicks ?? durationTickCount)
            : undefined,
        }}
        axisLeft={{
          tickSize: 0,
          tickPadding: 8,
          legend: leftAxisName,
          legendPosition: 'middle',
          legendOffset: axisLeftLegendOffset,
          format: isHorizontal ? undefined : durationTick,
          tickValues: isHorizontal
            ? undefined
            : (countTicks ?? durationTickCount),
        }}
        gridYValues={isHorizontal ? undefined : (countTicks ?? undefined)}
        gridXValues={isHorizontal ? (countTicks ?? undefined) : undefined}
        theme={THEME}
        tooltip={({ color, indexValue, id, formattedValue }) => (
          <ChartTooltip
            color={color}
            title={String(indexValue)}
            label={seriesName(String(id))}
            value={formattedValue}
          />
        )}
      />
    </ChartFrame>
  )
}
