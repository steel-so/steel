import { InformationCircleIcon } from '@hugeicons-pro/core-stroke-rounded'
import { SteelIcon } from '@/components/icon/icon'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

type IconType = Parameters<typeof SteelIcon>[0]['icon']

const numberFormat = new Intl.NumberFormat('pt-BR')

export function formatMetric(value: number): string {
  return numberFormat.format(value)
}

/**
 * KPI tile: label with an icon chip, big tabular value, optional hint line.
 * `trend` colours the hint (positive = green, negative = red).
 */
export function CrmMetricCard({
  icon,
  label,
  value,
  hint,
  info,
  trend,
  className,
}: {
  icon: IconType
  label: string
  value: string | number
  hint?: string
  /** Explanation behind a focusable info button next to the label. */
  info?: string
  trend?: 'up' | 'down'
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-xl border border-border/70 bg-card p-4 shadow-xs',
        className,
      )}
    >
      <div className='flex items-center justify-between gap-2'>
        <span className='flex min-w-0 items-center gap-1 font-medium text-muted-foreground text-xs leading-tight'>
          {label}
          {info ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type='button'
                    aria-label={info}
                    className='inline-flex size-4 shrink-0 items-center justify-center rounded-full hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring'
                  />
                }
              >
                <SteelIcon icon={InformationCircleIcon} size={14} />
              </TooltipTrigger>
              <TooltipContent className='max-w-64'>{info}</TooltipContent>
            </Tooltip>
          ) : null}
        </span>
        <span className='flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground'>
          <SteelIcon icon={icon} size={15} strokeWidth={2} />
        </span>
      </div>
      <div className='space-y-0.5'>
        <p className='font-heading font-semibold text-2xl tabular-nums tracking-tight'>
          {typeof value === 'number' ? formatMetric(value) : value}
        </p>
        {hint ? (
          <p
            className={cn(
              'text-xs',
              trend === 'up' && 'text-emerald-600 dark:text-emerald-400',
              trend === 'down' && 'text-red-600 dark:text-red-400',
              !trend && 'text-muted-foreground',
            )}
          >
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  )
}
