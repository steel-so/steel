'use client'

import {
  ArrowDown01Icon,
  ArrowUp01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import { ResponsiveBar } from '@nivo/bar'
import { ResponsiveLine } from '@nivo/line'
import { ResponsivePie } from '@nivo/pie'
import * as React from 'react'
import { useDashboardDisplay } from '@/app/_components/crm/dashboard/dashboard-display'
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
import { useDashboardLookups } from '@/src/hooks/use-crm-dashboard-tv'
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

/** Paleta mais clara/saturada para o fundo escuro do modo TV. */
const TV_COLORS = [
  '#818cf8',
  '#4ade80',
  '#fbbf24',
  '#f472b6',
  '#22d3ee',
  '#c084fc',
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
const TV_THEME = nivoTheme(16)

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
  refreshKey: number,
  tv?: { token: string; widgetId: string },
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
    refreshKey,
    tv,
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
 * Número único (chart "aggregate"). No modo TV o número escala com o
 * tamanho do bloco (container query) — legível do outro lado da sala em
 * 1080p ou 4K.
 */
export function AggregateTile({
  value,
  config,
  changePct,
  tv,
}: {
  value: number
  config: ChartConfig
  changePct: number | null
  tv: boolean
}) {
  const formatted = formatAggregate(value, config)
  const isDuration = durationUnitSeconds(config) !== null
  const isUp = changePct !== null && changePct >= 0
  // Sem título próprio, o cabeçalho do widget já mostra o rótulo do número.
  const highlight =
    config.color &&
    (config.colorAbove === undefined || value > config.colorAbove)
      ? config.color
      : undefined
  const caption = tv || !config.title ? null : config.xAxisName
  return (
    <div
      className='flex h-full flex-col items-center justify-center text-muted-foreground'
      style={tv ? { containerType: 'size' } : undefined}
    >
      <span
        data-testid='aggregate-value'
        className={cn(
          'font-heading font-semibold text-foreground tabular-nums leading-none',
          !tv && 'text-4xl',
        )}
        style={{
          ...(highlight ? { color: highlight } : {}),
          ...(tv ? { fontSize: 'min(62cqh, 26cqw)' } : {}),
        }}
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
            tv ? 'text-[max(0.9rem,7cqh)]' : 'text-xs',
            isUp
              ? 'bg-emerald-500/15 text-emerald-500'
              : 'bg-rose-500/15 text-rose-500',
          )}
        >
          <SteelIcon
            icon={isUp ? ArrowUp01Icon : ArrowDown01Icon}
            className={tv ? 'size-[1em]' : 'size-3'}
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
  /** Id do widget: no link da TV, os dados vêm por ele. */
  widgetId?: string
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
  tv,
}: {
  text: string
  config: ChartConfig
  tv: boolean
}) {
  const caption = tv || !config.title ? null : config.xAxisName
  return (
    <div
      className='flex h-full flex-col items-center justify-center text-muted-foreground'
      style={tv ? { containerType: 'size' } : undefined}
    >
      <span
        data-testid='calculated-value'
        className={cn(
          'font-heading font-semibold text-foreground tabular-nums leading-none',
          !tv && 'text-4xl',
        )}
        style={{
          ...(config.color ? { color: config.color } : {}),
          ...(tv ? { fontSize: 'min(62cqh, 26cqw)' } : {}),
        }}
      >
        {text}
      </span>
      {caption ? (
        <span className='mt-1 text-xs uppercase tracking-wide'>{caption}</span>
      ) : null}
    </div>
  )
}

function useOperandRows(
  workspaceId: string,
  operand: CalculatedOperand,
  refreshKey: number,
  lookups: ReturnType<typeof useDashboardDisplay>['lookups'],
) {
  const source = operand.kind === 'metric' ? operand.source : undefined
  const rows = useChartRows(
    workspaceId,
    source ?? 'companies',
    refreshKey,
    undefined,
    source === undefined,
  )
  const names = useDashboardLookups(
    !source || !sourceNeedsLookups(source) ? null : workspaceId,
    lookups,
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
  const { variant, refreshKey, lookups } = useDashboardDisplay()
  const tv = variant === 'tv'
  const a = useOperandRows(workspaceId, calculated.a, refreshKey, lookups)
  const b = useOperandRows(workspaceId, calculated.b, refreshKey, lookups)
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
          colors={[config.color ?? (tv ? TV_COLORS[0] : COLORS[0])]}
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
          theme={tv ? TV_THEME : THEME}
          tooltip={({ point }) => (
            <ChartTooltip
              color={point.seriesColor}
              title={String(point.data.xFormatted)}
              label={String(point.seriesId)}
              value={format(Number(point.data.y))}
              large={tv}
            />
          )}
        />
      </ChartFrame>
    )
  }

  return <CalculatedTile text={format(value)} config={config} tv={tv} />
}

function StandardChartWidget({
  workspaceId,
  config,
  widgetId,
}: {
  workspaceId: string
  config: ChartConfig
  widgetId?: string
}) {
  const { variant, refreshKey, tvToken, lookups } = useDashboardDisplay()
  const tv = variant === 'tv'
  const theme = tv ? TV_THEME : THEME
  const palette = tv ? TV_COLORS : COLORS
  const tvSource = React.useMemo(
    () => (tvToken && widgetId ? { token: tvToken, widgetId } : undefined),
    [tvToken, widgetId],
  )
  const { items, isLoading, error, reload } = useChartRows(
    workspaceId,
    config.source,
    refreshKey,
    tvSource,
  )
  const names = useDashboardLookups(
    tvToken || !sourceNeedsLookups(config.source) ? null : workspaceId,
    lookups,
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
        tv={tv}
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
  const scale = tv ? 1.5 : 1
  const TICK_SPACE_X = 24 * scale
  const AXIS_NAME_SPACE_X = 20 * scale
  // Barra horizontal: as categorias (ex.: nomes de agentes) ficam à
  // esquerda — reserva a largura do rótulo mais longo (com teto).
  const longestLabel = data.categories.reduce(
    (max, category) => Math.max(max, category.length),
    0,
  )
  const TICK_SPACE_Y = isHorizontal
    ? Math.min(Math.max(32, longestLabel * 6.5 * scale + 12), 220 * scale)
    : 32 * scale
  const AXIS_NAME_SPACE_Y = 20 * scale

  const bottomMargin = TICK_SPACE_X + (bottomAxisName ? AXIS_NAME_SPACE_X : 0)
  const axisBottomLegendOffset = TICK_SPACE_X + AXIS_NAME_SPACE_X / 2 + 4

  const leftMargin = TICK_SPACE_Y + (leftAxisName ? AXIS_NAME_SPACE_Y : 0)
  const axisLeftLegendOffset = -(TICK_SPACE_Y + AXIS_NAME_SPACE_Y / 2 + 4)

  const tooltipLarge = tv
  const seriesLegend = legendItemsOf(data.seriesKeys, palette, config)

  /* --------------------------------- funnel -------------------------------- */
  if (config.chartType === 'funnel') {
    return (
      <FunnelChart
        steps={data.categories.map((label) => ({
          label,
          value: data.totalOf(label),
        }))}
        config={config}
        palette={palette}
        tv={tv}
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
      palette,
      { legend: config.legend, yAxisName: '' },
    )
    return (
      <ChartFrame legend={<ChartLegend items={pieLegend} large={tv} />}>
        <ResponsivePie
          data={pieData}
          margin={{ top: 12, right: 12, bottom: 12, left: 12 }}
          innerRadius={0.5}
          padAngle={1}
          cornerRadius={3}
          colors={palette}
          borderWidth={0}
          enableArcLinkLabels={false}
          enableArcLabels={config.dataLabels}
          arcLabelsTextColor='#fff'
          theme={theme}
          tooltip={({ datum }) => (
            <ChartTooltip
              color={datum.color}
              label={String(datum.label)}
              value={datum.formattedValue}
              large={tooltipLarge}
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
      <ChartFrame legend={<ChartLegend items={seriesLegend} large={tv} />}>
        <ResponsiveLine
          data={lineData}
          margin={{
            top: 16 * scale,
            right: 32 * scale,
            bottom: bottomMargin,
            left: leftMargin + 8 * scale,
          }}
          colors={palette}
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
            tickValues: countTicks ?? undefined,
          }}
          gridYValues={countTicks ?? undefined}
          yFormat={durationTick}
          theme={theme}
          tooltip={({ point }) => (
            <ChartTooltip
              color={point.seriesColor}
              title={String(point.data.xFormatted)}
              label={String(point.seriesId)}
              value={String(point.data.yFormatted)}
              large={tooltipLarge}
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
    <ChartFrame legend={<ChartLegend items={seriesLegend} large={tv} />}>
      <ResponsiveBar
        data={barData}
        keys={data.seriesKeys}
        indexBy='category'
        layout={isHorizontal ? 'horizontal' : 'vertical'}
        groupMode={config.stacked ? 'stacked' : 'grouped'}
        margin={{ top: 12, right: 16, bottom: bottomMargin, left: leftMargin }}
        padding={0.3}
        colors={palette}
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
          tickValues: isHorizontal ? (countTicks ?? undefined) : undefined,
        }}
        axisLeft={{
          tickSize: 0,
          tickPadding: 8,
          legend: leftAxisName,
          legendPosition: 'middle',
          legendOffset: axisLeftLegendOffset,
          format: isHorizontal ? undefined : durationTick,
          tickValues: isHorizontal ? undefined : (countTicks ?? undefined),
        }}
        gridYValues={isHorizontal ? undefined : (countTicks ?? undefined)}
        gridXValues={isHorizontal ? (countTicks ?? undefined) : undefined}
        theme={theme}
        tooltip={({ color, indexValue, id, formattedValue }) => (
          <ChartTooltip
            color={color}
            title={String(indexValue)}
            label={String(id)}
            value={formattedValue}
            large={tooltipLarge}
          />
        )}
      />
    </ChartFrame>
  )
}
