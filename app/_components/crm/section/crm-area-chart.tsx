'use client'

import { useId } from 'react'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart'
import { cn } from '@/lib/utils'

export type CrmAreaSeries = {
  key: string
  label: string
  /** CSS colour; defaults to the theme's chart palette in order. */
  color?: string
}

const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact' })

/**
 * Time-series area chart on the shadcn `ChartContainer`. Rows are flat
 * objects keyed by `xKey` plus one numeric field per series.
 */
export function CrmAreaChart({
  data,
  xKey,
  series,
  formatX = (value) => String(value),
  stacked = false,
  className,
}: {
  data: Record<string, string | number>[]
  xKey: string
  series: CrmAreaSeries[]
  formatX?: (value: string | number) => string
  stacked?: boolean
  className?: string
}) {
  const uid = useId().replace(/:/g, '')
  const config = Object.fromEntries(
    series.map((item, index) => [
      item.key,
      {
        label: item.label,
        color: item.color ?? `var(--chart-${(index % 5) + 1})`,
      },
    ]),
  ) satisfies ChartConfig

  return (
    <ChartContainer config={config} className={cn('h-64 w-full', className)}>
      <AreaChart data={data} margin={{ left: 4, right: 8, top: 8 }}>
        <defs>
          {series.map((item) => (
            <linearGradient
              key={item.key}
              id={`${uid}-${item.key}`}
              x1='0'
              y1='0'
              x2='0'
              y2='1'
            >
              <stop
                offset='5%'
                stopColor={`var(--color-${item.key})`}
                stopOpacity={0.35}
              />
              <stop
                offset='95%'
                stopColor={`var(--color-${item.key})`}
                stopOpacity={0.02}
              />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid vertical={false} strokeDasharray='3 3' />
        <XAxis
          dataKey={xKey}
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={32}
          tickFormatter={formatX}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={40}
          tickFormatter={(value: number) => compact.format(value)}
        />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              indicator='dot'
              labelFormatter={(value) => formatX(value as string | number)}
            />
          }
        />
        {series.map((item) => (
          <Area
            key={item.key}
            dataKey={item.key}
            type='monotone'
            stroke={`var(--color-${item.key})`}
            strokeWidth={2}
            fill={`url(#${uid}-${item.key})`}
            stackId={stacked ? 'a' : undefined}
          />
        ))}
        {series.length > 1 ? (
          <ChartLegend content={<ChartLegendContent />} />
        ) : null}
      </AreaChart>
    </ChartContainer>
  )
}
