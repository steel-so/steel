import { DashboardSquare01Icon } from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import type { ReportKpi } from '@/src/lib/crm-reports/types'
import { formatReportValue } from './sales-performance/format'

export const REPORT_SUMMARY_LIMIT = 4

/** Title, description and actions of a report page, with the link to the dashboards. */
export function ReportPageHeader({
  title,
  description,
  slug,
  actions,
}: {
  title: string
  description?: string
  slug: string
  actions?: ReactNode
}) {
  return (
    <header className='flex flex-wrap items-start justify-between gap-3'>
      <div className='min-w-0 max-w-3xl'>
        <h1 className='font-heading font-semibold text-xl'>{title}</h1>
        {description ? (
          <p className='mt-1 text-muted-foreground text-sm'>{description}</p>
        ) : null}
      </div>
      <div className='flex items-center gap-2'>
        <Button
          variant='outline'
          size='sm'
          render={<Link href={`/${slug}/crm/dashboards`} />}
        >
          <SteelIcon icon={DashboardSquare01Icon} size={14} strokeWidth={2} />
          Abrir painel
        </Button>
        {actions}
      </div>
    </header>
  )
}

/** At most four key totals as plain figures; the charts live in the dashboards. */
export function ReportSummaryStrip({ kpis }: { kpis: ReportKpi[] }) {
  const shown = kpis.slice(0, REPORT_SUMMARY_LIMIT)
  if (shown.length === 0) return null
  return (
    <dl
      aria-label='Resumo'
      className='flex flex-wrap gap-x-8 gap-y-2 rounded-lg border bg-card px-4 py-3'
    >
      {shown.map((kpi) => (
        <div key={kpi.key} data-kpi={kpi.key} title={kpi.hint}>
          <dt className='text-muted-foreground text-xs'>{kpi.label}</dt>
          <dd className='font-semibold text-lg tabular-nums'>
            {formatReportValue(kpi.value, kpi.format)}
          </dd>
        </div>
      ))}
    </dl>
  )
}
