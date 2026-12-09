'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import * as React from 'react'
import {
  DASHBOARD_FILTER_PERIOD_LABELS,
  type DashboardFilterValues,
  type FilterOption,
  readFilterValues,
  withFilterValue,
  withoutFilterValues,
} from '@/app/_components/crm/dashboard/dashboard-filters'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  DASHBOARD_FILTER_PERIODS,
  type DashboardFilter,
} from '@/src/schemas/crm-dashboard.schema'

const SELECT_CLASS =
  'h-8 max-w-56 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30'

/** Filter values live in the URL (`?f_<key>=…`): a link shares the view. */
export function useDashboardFilterValues(filters: DashboardFilter[]) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const params = searchParams ?? new URLSearchParams()
  const values = React.useMemo(
    () => readFilterValues(filters, params),
    [filters, params.toString()],
  )

  const go = React.useCallback(
    (next: URLSearchParams) => {
      const query = next.toString()
      router.replace(query ? `${pathname}?${query}` : pathname, {
        scroll: false,
      })
    },
    [router, pathname],
  )

  return {
    values,
    setValue: (key: string, value: string) =>
      go(withFilterValue(params, key, value)),
    clear: () => go(withoutFilterValues(params, filters)),
  }
}

export function DashboardFilterBar({
  filters,
  values,
  options,
  onChange,
  onClear,
  className,
}: {
  filters: DashboardFilter[]
  values: DashboardFilterValues
  options: Record<string, FilterOption[]>
  onChange: (key: string, value: string) => void
  onClear: () => void
  className?: string
}) {
  if (filters.length === 0) return null
  const hasActive = Object.keys(values).length > 0

  return (
    <fieldset
      aria-label='Filtros do painel'
      className={cn(
        'm-0 flex min-w-0 shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-0 border-b bg-muted/20 px-4 py-2',
        className,
      )}
    >
      {filters.map((filter) => {
        const value = values[filter.key] ?? ''
        const choices: FilterOption[] =
          filter.kind === 'period'
            ? DASHBOARD_FILTER_PERIODS.map((period) => ({
                value: period,
                label: DASHBOARD_FILTER_PERIOD_LABELS[period],
              }))
            : (options[filter.key] ?? [])
        const shared =
          value && !choices.some((choice) => choice.value === value)
            ? [{ value, label: value }]
            : []
        return (
          <label
            key={filter.key}
            className='flex items-center gap-1.5 text-muted-foreground text-xs'
          >
            <span>{filter.label}</span>
            <select
              aria-label={filter.label}
              className={SELECT_CLASS}
              value={value}
              onChange={(e) => onChange(filter.key, e.target.value)}
            >
              <option value=''>
                {filter.kind === 'period' ? 'Todo o histórico' : 'Todos'}
              </option>
              {[...shared, ...choices].map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.label}
                </option>
              ))}
            </select>
          </label>
        )
      })}
      {hasActive ? (
        <Button variant='ghost' size='sm' onClick={onClear}>
          Limpar filtros
        </Button>
      ) : null}
    </fieldset>
  )
}
