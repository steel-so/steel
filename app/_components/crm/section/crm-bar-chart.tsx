'use client'

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart'
import { cn } from '@/lib/utils'

export type CrmBarDatum = {
  key: string
  label: string
  value: number
  /** CSS colour; defaults to the theme's chart palette in order. */
  color?: string
}

const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact' })

/** One bar per category, each coloured through the shadcn chart config. */
export function CrmBarChart({
  data,
  valueLabel,
  className,
}: {
  data: CrmBarDatum[]
  valueLabel: string
  className?: string
}) {
  const config = {
    value: { label: valueLabel },
    ...Object.fromEntries(
      data.map((item, index) => [
        item.key,
        {
          label: item.label,
          color: item.color ?? `var(--chart-${(index % 5) + 1})`,
        },
      ]),
    ),
  } satisfies ChartConfig
  const rows = data.map((item) => ({
    key: item.key,
    value: item.value,
    fill: `var(--color-${item.key})`,
  }))

  return (
    <ChartContainer config={config} className={cn('h-56 w-full', className)}>
      <BarChart data={rows} margin={{ left: 4, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} strokeDasharray='3 3' />
        <XAxis
          dataKey='key'
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          tickFormatter={(key: string) =>
            (config as ChartConfig)[key]?.label as string
          }
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={40}
          tickFormatter={(value: number) => compact.format(value)}
        />
        <ChartTooltip
          cursor={false}
          content={<ChartTooltipContent hideLabel nameKey='key' />}
        />
        <Bar dataKey='value' radius={[6, 6, 0, 0]} maxBarSize={56} />
      </BarChart>
    </ChartContainer>
  )
}
