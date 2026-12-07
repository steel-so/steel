'use client'

import { type ReactNode, useMemo, useState } from 'react'
import { CrmAreaChart } from '@/app/_components/crm/section/crm-area-chart'
import { CrmBarChart } from '@/app/_components/crm/section/crm-bar-chart'
import { SteelIcon } from '@/components/icon/icon'
import { cn } from '@/lib/utils'

type IconType = Parameters<typeof SteelIcon>[0]['icon']

/** Identity row of a dashboard: icon chip, title, subtitle and a right slot. */
export function CrmDashboardHeader({
  icon,
  title,
  subtitle,
  tone = 'bg-primary/10 text-primary',
  children,
}: {
  icon: IconType
  title: string
  subtitle?: string | null
  tone?: string
  children?: ReactNode
}) {
  return (
    <header className='flex flex-wrap items-center gap-4'>
      <span
        className={cn(
          'flex size-12 shrink-0 items-center justify-center rounded-2xl',
          tone,
        )}
      >
        <SteelIcon icon={icon} size={22} strokeWidth={2} />
      </span>
      <div className='min-w-0 flex-1'>
        <h2 className='truncate font-heading font-semibold text-xl tracking-tight'>
          {title}
        </h2>
        {subtitle ? (
          <p className='truncate text-muted-foreground text-sm'>{subtitle}</p>
        ) : null}
      </div>
      {children}
    </header>
  )
}

/** Segmented control for a period or any small set of options. */
export function CrmPills<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  label: string
}) {
  return (
    <fieldset
      aria-label={label}
      className='m-0 flex min-w-0 gap-0.5 rounded-lg border-0 bg-muted p-0.5'
    >
      {options.map((option) => (
        <button
          key={option.value}
          type='button'
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'h-7 rounded-md px-2.5 font-medium text-xs transition-all',
            value === option.value
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  )
}

export function CrmDashboardCard({
  title,
  action,
  children,
  className,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={cn(
        'space-y-3 rounded-xl border border-border/70 bg-card p-4 shadow-xs',
        className,
      )}
    >
      <div className='flex items-center justify-between gap-3'>
        <h3 className='font-heading font-semibold text-sm tracking-tight'>
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  )
}

export type CrmChartMetric = { key: string; label: string; color?: string }

/** Area chart of one metric at a time, picked with pills above the chart. */
export function CrmMetricChart({
  title,
  data,
  metrics,
  formatX,
}: {
  title: string
  data: Record<string, string | number>[]
  metrics: CrmChartMetric[]
  formatX: (value: string | number) => string
}) {
  const [key, setKey] = useState(metrics[0]?.key ?? '')
  const metric = metrics.find((item) => item.key === key) ?? metrics[0]

  return (
    <CrmDashboardCard
      title={title}
      action={
        <CrmPills
          label='Métrica'
          value={metric.key}
          options={metrics.map((item) => ({
            value: item.key,
            label: item.label,
          }))}
          onChange={setKey}
        />
      }
    >
      {data.length > 0 ? (
        <CrmAreaChart
          data={data}
          xKey='date'
          formatX={formatX}
          className='h-72'
          series={[metric]}
        />
      ) : (
        <p className='py-20 text-center text-muted-foreground text-sm'>
          Sem dados no período.
        </p>
      )}
    </CrmDashboardCard>
  )
}

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const

/** Average of `field` per weekday over a daily series. */
export function CrmWeekdayChart({
  title,
  data,
  field,
  valueLabel,
}: {
  title: string
  data: Record<string, string | number>[]
  field: string
  valueLabel: string
}) {
  const bars = useMemo(() => {
    const sums = WEEKDAYS.map(() => ({ total: 0, days: 0 }))
    for (const row of data) {
      const day = new Date(`${String(row.date).slice(0, 10)}T00:00:00`).getDay()
      if (Number.isNaN(day)) continue
      sums[day].total += Number(row[field] ?? 0)
      sums[day].days += 1
    }
    return WEEKDAYS.map((label, day) => ({
      key: label,
      label,
      value: sums[day].days ? Math.round(sums[day].total / sums[day].days) : 0,
    }))
  }, [data, field])

  return (
    <CrmDashboardCard title={title}>
      <CrmBarChart data={bars} valueLabel={valueLabel} className='h-56' />
    </CrmDashboardCard>
  )
}
