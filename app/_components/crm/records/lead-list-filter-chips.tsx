'use client'

import { Cancel01Icon } from '@hugeicons-pro/core-stroke-rounded'
import { STAGE_LABELS } from '@/app/_components/crm/crm-lead-stage'
import { SteelIcon } from '@/components/icon/icon'
import type { LeadListFilters } from '@/src/lib/crm-lead-list-filters'

type ChipKey = 'stage' | 'ownerId' | 'period'

const formatDay = (key: string) => key.split('-').reverse().join('/')

export function periodLabel(from?: string, to?: string): string | null {
  if (from && to) {
    return from === to
      ? formatDay(from)
      : `${formatDay(from)} a ${formatDay(to)}`
  }
  if (from) return `a partir de ${formatDay(from)}`
  if (to) return `até ${formatDay(to)}`
  return null
}

/** Removable chips for the filters that came from the URL or the filter panel. */
export function LeadListFilterChips({
  filters,
  ownerName,
  onChange,
}: {
  filters: LeadListFilters
  ownerName?: string | null
  onChange: (next: LeadListFilters) => void
}) {
  const period = periodLabel(filters.from, filters.to)
  const chips: { key: ChipKey; label: string }[] = [
    ...(filters.stage
      ? [
          {
            key: 'stage' as const,
            label: `Estágio: ${STAGE_LABELS[filters.stage]}`,
          },
        ]
      : []),
    ...(filters.ownerId
      ? [
          {
            key: 'ownerId' as const,
            label: `Vendedor: ${ownerName ?? 'Responsável'}`,
          },
        ]
      : []),
    ...(period
      ? [{ key: 'period' as const, label: `Captados: ${period}` }]
      : []),
  ]
  if (chips.length === 0) return null

  const remove = (key: ChipKey) => {
    const { stage, ownerId, from, to } = filters
    if (key === 'stage') onChange({ ownerId, from, to })
    else if (key === 'ownerId') onChange({ stage, from, to })
    else onChange({ stage, ownerId })
  }

  return (
    <ul
      aria-label='Filtros ativos'
      className='flex shrink-0 flex-wrap items-center gap-1.5 border-b px-4 py-2'
    >
      {chips.map((chip) => (
        <li
          key={chip.key}
          data-filter-chip={chip.key}
          className='inline-flex items-center gap-1 rounded-full bg-primary/10 py-0.5 pr-1 pl-2.5 text-primary text-xs'
        >
          {chip.label}
          <button
            type='button'
            onClick={() => remove(chip.key)}
            aria-label={`Remover filtro ${chip.label}`}
            className='inline-flex size-4 items-center justify-center rounded-full hover:bg-primary/20'
          >
            <SteelIcon icon={Cancel01Icon} strokeWidth={2} className='size-3' />
          </button>
        </li>
      ))}
    </ul>
  )
}
