'use client'

import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  ArrowUpDownIcon,
  Cancel01Icon,
  FilterIcon,
  Search01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import type { ReactNode, Ref } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export type TableSortDirection = 'asc' | 'desc'
export type TableSort = { key: string; direction: TableSortDirection }
export type TableSortOption = { key: string; label: string }
export type TableToolbarAnchor = { 'data-tour': string }

export type TableToolbarAnchors = Partial<
  Record<'search' | 'filter' | 'sort' | 'new' | 'board', TableToolbarAnchor>
>

/** Toggles ascending, then descending, then back to the source order. */
export function nextSort(
  current: TableSort | null,
  key: string,
): TableSort | null {
  if (current?.key !== key) return { key, direction: 'asc' }
  if (current.direction === 'asc') return { key, direction: 'desc' }
  return null
}

function SortPopover({
  options,
  sort,
  onChange,
  anchor,
}: {
  options: TableSortOption[]
  sort: TableSort | null
  onChange: (next: TableSort | null) => void
  anchor?: TableToolbarAnchor
}) {
  const active = options.find((option) => option.key === sort?.key)
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant='outline'
            size='sm'
            {...anchor}
            className='max-w-56 gap-1.5'
          >
            <SteelIcon
              icon={
                sort
                  ? sort.direction === 'asc'
                    ? ArrowUp01Icon
                    : ArrowDown01Icon
                  : ArrowUpDownIcon
              }
              strokeWidth={2}
            />
            <span>Ordenar</span>
            {active ? (
              <span className='truncate text-muted-foreground text-xs'>
                {active.label}
              </span>
            ) : null}
          </Button>
        }
      />
      <PopoverContent align='end' className='w-72 gap-3'>
        <p className='font-medium text-sm'>Ordenar por</p>
        <div className='flex max-h-48 flex-col gap-0.5 overflow-y-auto'>
          {options.map((option) => (
            <button
              key={option.key}
              type='button'
              aria-pressed={sort?.key === option.key}
              onClick={() =>
                onChange({
                  key: option.key,
                  direction: sort?.direction ?? 'asc',
                })
              }
              className={cn(
                'min-h-8 shrink-0 truncate rounded px-2 py-1.5 text-left text-sm hover:bg-muted',
                sort?.key === option.key && 'bg-muted font-medium',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className='flex gap-1.5'>
          {(
            [
              ['asc', 'Crescente', ArrowUp01Icon],
              ['desc', 'Decrescente', ArrowDown01Icon],
            ] as const
          ).map(([direction, label, icon]) => (
            <Button
              key={direction}
              variant={sort?.direction === direction ? 'default' : 'outline'}
              size='xs'
              className='flex-1'
              disabled={!sort}
              aria-pressed={sort?.direction === direction}
              onClick={() =>
                sort ? onChange({ key: sort.key, direction }) : undefined
              }
            >
              <SteelIcon icon={icon} strokeWidth={2} />
              {label}
            </Button>
          ))}
        </div>
        <Button
          variant='ghost'
          size='sm'
          disabled={!sort}
          onClick={() => onChange(null)}
        >
          <SteelIcon icon={Cancel01Icon} strokeWidth={2} />
          Limpar
        </Button>
      </PopoverContent>
    </Popover>
  )
}

/**
 * The one slim toolbar row both CRM table engines share: title with its
 * count, search, labelled Filtrar / Ordenar popovers, secondary actions and
 * the primary action.
 */
export function TableToolbar({
  title,
  count,
  search,
  onSearch,
  searchPlaceholder,
  searchRef,
  filters,
  activeFilters = 0,
  onClearFilters,
  filterTriggerProps,
  sortOptions,
  sort = null,
  onSortChange,
  actions,
  primary,
  anchors,
  className,
}: {
  title?: string
  count?: number
  search: string
  onSearch: (value: string) => void
  searchPlaceholder: string
  searchRef?: Ref<HTMLInputElement>
  /** Content of the Filtrar popover; the button is hidden without it. */
  filters?: ReactNode
  activeFilters?: number
  /** Adds a "Limpar filtros" action to the popover. */
  onClearFilters?: () => void
  filterTriggerProps?: { 'data-shortcut-filters'?: boolean }
  /** Columns the Ordenar popover offers; the button is hidden when empty. */
  sortOptions?: TableSortOption[]
  sort?: TableSort | null
  onSortChange?: (next: TableSort | null) => void
  /** Secondary actions (import, export, columns, view switch). */
  actions?: ReactNode
  /** The primary "Novo ..." button. */
  primary?: ReactNode
  anchors?: TableToolbarAnchors
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex shrink-0 flex-wrap items-center gap-2 px-4 py-3',
        className,
      )}
    >
      {title ? (
        <h2 className='font-heading font-semibold text-lg'>{title}</h2>
      ) : null}
      {title && count !== undefined ? (
        <span className='rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[11px] text-primary'>
          {count}
        </span>
      ) : null}
      <div
        {...anchors?.search}
        className={cn('relative min-w-48 flex-1', title && 'ml-2')}
      >
        <SteelIcon
          icon={Search01Icon}
          strokeWidth={2}
          className='-translate-y-1/2 absolute top-1/2 left-2.5 size-4 text-muted-foreground'
        />
        <Input
          ref={searchRef}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          className='h-8 pl-8'
        />
      </div>
      {filters ? (
        <Popover>
          <PopoverTrigger
            render={
              <Button
                variant='outline'
                size='sm'
                aria-label='Filtrar'
                {...filterTriggerProps}
                {...anchors?.filter}
                className='gap-1.5'
              >
                <SteelIcon icon={FilterIcon} strokeWidth={2} />
                <span>Filtrar</span>
                {activeFilters > 0 ? (
                  <span className='rounded bg-primary px-1 text-primary-foreground text-xs'>
                    {activeFilters}
                  </span>
                ) : null}
              </Button>
            }
          />
          <PopoverContent
            align='end'
            className='max-h-[70vh] w-72 gap-3 overflow-y-auto'
          >
            <div className='grid gap-3'>{filters}</div>
            {onClearFilters ? (
              <Button
                variant='ghost'
                size='sm'
                onClick={onClearFilters}
                disabled={activeFilters === 0}
              >
                <SteelIcon icon={Cancel01Icon} strokeWidth={2} />
                Limpar filtros
              </Button>
            ) : null}
          </PopoverContent>
        </Popover>
      ) : null}
      {sortOptions && sortOptions.length > 0 && onSortChange ? (
        <SortPopover
          options={sortOptions}
          sort={sort}
          onChange={onSortChange}
          anchor={anchors?.sort}
        />
      ) : null}
      {actions}
      {primary}
    </div>
  )
}
