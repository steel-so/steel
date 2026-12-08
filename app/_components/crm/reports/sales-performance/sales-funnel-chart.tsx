import Link from 'next/link'
import { cn } from '@/lib/utils'
import { type DrillDownRange, leadsHref } from './drill-down'
import { formatReportValue } from './format'

type Row = Record<string, unknown>

/** The funnel as bars (width = share of the leads captured) with the step conversion between them. */
export function SalesFunnelChart({
  rows,
  slug,
  range,
}: {
  rows: Row[]
  slug: string
  range: DrillDownRange
}) {
  const total = Number(rows[0]?.reached ?? 0)

  if (total === 0) {
    return (
      <p className='py-8 text-center text-muted-foreground text-sm'>
        Nenhum lead captado no período.
      </p>
    )
  }

  return (
    <ol aria-label='Funil de conversão por etapa' className='space-y-2'>
      {rows.map((row) => {
        const stage = String(row.stage)
        const lost = stage === 'LOST'
        const reached = Number(row.reached ?? 0)
        const width = Math.max((reached / total) * 100, reached > 0 ? 2 : 0)
        return (
          <li key={stage} data-stage={stage} className='space-y-1'>
            <div className='flex items-baseline justify-between gap-3 text-sm'>
              <Link
                href={leadsHref(slug, range, { stage })}
                className='font-medium hover:underline'
              >
                {String(row.label)}
              </Link>
              <span className='text-muted-foreground tabular-nums'>
                {formatReportValue(reached, 'int')} leads
                {row.conversion !== null && row.conversion !== undefined
                  ? ` · ${formatReportValue(row.conversion, 'percent')} avançam`
                  : ''}
              </span>
            </div>
            <div className='h-2.5 overflow-hidden rounded-full bg-muted'>
              <div
                className={cn(
                  'h-full rounded-full',
                  lost ? 'bg-destructive/70' : 'bg-primary',
                )}
                style={{ width: `${width}%` }}
              />
            </div>
          </li>
        )
      })}
    </ol>
  )
}
