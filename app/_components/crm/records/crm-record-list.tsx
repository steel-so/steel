'use client'

import {
  FilterIcon,
  PlusSignIcon,
  Search01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import { type ReactNode, useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { initialsOf } from './crm-record-format'

export type ChipTone =
  | 'blue'
  | 'amber'
  | 'emerald'
  | 'violet'
  | 'orange'
  | 'rose'
  | 'slate'

const DOT_TONE: Record<ChipTone, string> = {
  blue: 'bg-blue-500',
  amber: 'bg-amber-500',
  emerald: 'bg-emerald-500',
  violet: 'bg-violet-500',
  orange: 'bg-orange-500',
  rose: 'bg-rose-500',
  slate: 'bg-muted-foreground/60',
}

export function RecordChip({
  label,
  tone = 'slate',
  className,
}: {
  label: string
  tone?: ChipTone
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded border bg-background px-1.5 py-0.5 font-mono text-[10px] uppercase leading-none tracking-wide',
        className,
      )}
    >
      <span className={cn('size-1.5 shrink-0 rounded-full', DOT_TONE[tone])} />
      <span className='truncate'>{label}</span>
    </span>
  )
}

export function RecordAvatar({
  name,
  src,
  className,
}: {
  name: string
  src?: string | null
  className?: string
}) {
  return (
    <span
      className={cn(
        'flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted font-medium text-muted-foreground text-xs',
        className,
      )}
    >
      {src ? (
        <img src={src} alt='' className='size-full object-cover' />
      ) : (
        initialsOf(name)
      )}
    </span>
  )
}

export type RecordListItem = {
  id: string
  name: string
  subtitle?: string | null
  avatarUrl?: string | null
  ago?: string
  fresh?: boolean
  chips: { label: string; tone?: ChipTone }[]
}

export type RecordFilterOption = { value: string; label: string }

const FILTER_SEARCH_THRESHOLD = 8

export function RecordFilter({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: RecordFilterOption[]
  onChange: (value: string) => void
}) {
  const [query, setQuery] = useState('')
  const needle = query.trim().toLocaleLowerCase('pt-BR')
  const visible = needle
    ? options.filter((option) =>
        option.label.toLocaleLowerCase('pt-BR').includes(needle),
      )
    : options
  const shown = [...(needle ? [] : [{ value: '', label: 'Todos' }]), ...visible]

  return (
    <div className='grid gap-1.5'>
      <span className='font-mono text-[10px] text-muted-foreground uppercase tracking-wide'>
        {label}
      </span>
      {options.length > FILTER_SEARCH_THRESHOLD ? (
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder='Buscar...'
          aria-label={`Buscar em ${label}`}
          className='h-7 text-xs'
        />
      ) : null}
      <div className='flex max-h-48 flex-col gap-0.5 overflow-y-auto'>
        {shown.map((option) => (
          <button
            key={option.value}
            type='button'
            onClick={() => onChange(option.value)}
            title={option.label}
            className={cn(
              'min-h-8 shrink-0 truncate rounded px-2 py-1.5 text-left text-sm hover:bg-muted',
              value === option.value && 'bg-muted font-medium',
            )}
          >
            {option.label}
          </button>
        ))}
        {shown.length === 0 ? (
          <span className='px-2 py-1.5 text-muted-foreground text-xs'>
            Nenhum resultado
          </span>
        ) : null}
      </div>
    </div>
  )
}

export function CrmRecordList({
  title,
  total,
  items,
  selectedId,
  onSelect,
  search,
  onSearch,
  searchPlaceholder,
  filters,
  activeFilters,
  onNew,
  newLabel,
  headerExtra,
  isLoading,
  emptyLabel,
}: {
  title: string
  total: number
  items: RecordListItem[]
  selectedId: string | null
  onSelect: (id: string) => void
  search: string
  onSearch: (value: string) => void
  searchPlaceholder: string
  filters?: ReactNode
  activeFilters?: number
  onNew?: () => void
  newLabel?: string
  headerExtra?: ReactNode
  isLoading: boolean
  emptyLabel: string
}) {
  return (
    <div className='flex h-full min-h-0 flex-col'>
      <div className='flex shrink-0 items-center gap-2 px-4 pt-4 pb-3'>
        <h2 className='font-heading font-semibold text-lg'>{title}</h2>
        <span className='rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[11px] text-primary'>
          {total}
        </span>
        <div className='ml-auto flex items-center gap-1.5'>
          {headerExtra}
          {onNew ? (
            <Button
              size='icon-sm'
              variant='outline'
              onClick={onNew}
              aria-label={newLabel}
              title={newLabel}
            >
              <SteelIcon icon={PlusSignIcon} strokeWidth={2} />
            </Button>
          ) : null}
        </div>
      </div>
      <div className='flex shrink-0 items-center gap-2 border-b px-4 pb-3'>
        <div className='relative min-w-0 flex-1'>
          <SteelIcon
            icon={Search01Icon}
            strokeWidth={2}
            className='-translate-y-1/2 absolute top-1/2 left-2.5 size-4 text-muted-foreground'
          />
          <Input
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
                  size='icon-sm'
                  aria-label='Filtrar'
                  className='relative'
                >
                  <SteelIcon icon={FilterIcon} strokeWidth={2} />
                  {activeFilters ? (
                    <span className='absolute -top-1 -right-1 flex size-3.5 items-center justify-center rounded-full bg-primary text-[9px] text-primary-foreground'>
                      {activeFilters}
                    </span>
                  ) : null}
                </Button>
              }
            />
            <PopoverContent align='end' className='w-72'>
              <div className='grid gap-3'>{filters}</div>
            </PopoverContent>
          </Popover>
        ) : null}
      </div>
      <div className='min-h-0 flex-1 overflow-y-auto'>
        {isLoading ? (
          <div className='space-y-3 p-4'>
            {['a', 'b', 'c', 'd', 'e'].map((key) => (
              <Skeleton key={key} className='h-16 w-full' />
            ))}
          </div>
        ) : items.length === 0 ? (
          <p className='p-6 text-center text-muted-foreground text-sm'>
            {emptyLabel}
          </p>
        ) : (
          <ul className='divide-y'>
            {items.map((item) => {
              const active = item.id === selectedId
              return (
                <li key={item.id}>
                  <button
                    type='button'
                    onClick={() => onSelect(item.id)}
                    aria-current={active}
                    className={cn(
                      'flex w-full gap-3 px-4 py-3 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/60',
                      active && 'bg-muted/70',
                    )}
                  >
                    <RecordAvatar name={item.name} src={item.avatarUrl} />
                    <span className='flex min-w-0 flex-1 flex-col gap-1'>
                      <span className='flex items-center gap-1.5'>
                        <span className='truncate font-medium text-sm'>
                          {item.name}
                        </span>
                        {item.fresh ? (
                          <span
                            role='img'
                            aria-label='Novo'
                            className='size-1.5 shrink-0 rounded-full bg-rose-500'
                          />
                        ) : null}
                        <span className='ml-auto shrink-0 text-muted-foreground text-xs'>
                          {item.ago}
                        </span>
                      </span>
                      {item.subtitle ? (
                        <span className='truncate text-muted-foreground text-xs'>
                          {item.subtitle}
                        </span>
                      ) : null}
                      {item.chips.length > 0 ? (
                        <span className='flex flex-wrap gap-1'>
                          {item.chips.map((chip) => (
                            <RecordChip
                              key={chip.label}
                              label={chip.label}
                              tone={chip.tone}
                            />
                          ))}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}

export type RecordView = { value: string; label: string; icon: IconType }
type IconType = Parameters<typeof SteelIcon>[0]['icon']

/** Segmented control that switches how a relationship tab is displayed. */
export function RecordViewToggle({
  views,
  value,
  onChange,
}: {
  views: RecordView[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div
      role='tablist'
      aria-label='Visão'
      className='inline-flex rounded-md border bg-muted/40 p-0.5'
    >
      {views.map((view) => (
        <button
          key={view.value}
          type='button'
          role='tab'
          aria-selected={value === view.value}
          onClick={() => onChange(view.value)}
          className={cn(
            'inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-xs transition-colors',
            value === view.value
              ? 'bg-background font-medium shadow-xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <SteelIcon icon={view.icon} strokeWidth={2} className='size-3.5' />
          {view.label}
        </button>
      ))}
    </div>
  )
}

/** Persists the chosen view in `?view=` without navigating. */
export function writeViewParam(value: string, fallback: string) {
  const url = new URL(window.location.href)
  if (value === fallback) url.searchParams.delete('view')
  else url.searchParams.set('view', value)
  window.history.replaceState(window.history.state, '', url)
}
