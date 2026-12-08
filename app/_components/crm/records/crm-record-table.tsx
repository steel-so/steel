'use client'

import {
  FilterIcon,
  PlusSignIcon,
  Search01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import type { ReactNode } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'
import {
  clampScore,
  leadTemperature,
  TEMPERATURE_BAR,
  TEMPERATURE_LABELS,
  TEMPERATURE_TEXT,
} from './crm-lead-temperature'
import { RecordAvatar } from './crm-record-list'

export type RecordColumn<T> = {
  key: string
  header: string
  className?: string
  cell: (row: T) => ReactNode
}

type RecordRow = { id: string; name: string; avatarUrl?: string | null }

export function RecordProgressBar({
  value,
  barClassName = 'bg-foreground/70',
}: {
  value: number
  barClassName?: string
}) {
  const percent = clampScore(value)
  return (
    <div className='flex items-center gap-2'>
      <div
        role='progressbar'
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className='h-1.5 w-20 overflow-hidden rounded-full bg-muted'
      >
        <div
          className={cn('h-full rounded-full', barClassName)}
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className='text-muted-foreground text-xs tabular-nums'>
        {percent}%
      </span>
    </div>
  )
}

/** Lead score (0–100) shown as its temperature: cold, warm or hot. */
export function LeadTemperatureCell({ score }: { score: number }) {
  const temperature = leadTemperature(score)
  return (
    <div className='flex items-center gap-2'>
      <RecordProgressBar
        value={score}
        barClassName={TEMPERATURE_BAR[temperature]}
      />
      <span
        className={cn('font-medium text-xs', TEMPERATURE_TEXT[temperature])}
      >
        {TEMPERATURE_LABELS[temperature]}
      </span>
    </div>
  )
}

export function RecordContactCell({
  primary,
  secondary,
}: {
  primary?: string | null
  secondary?: string | null
}) {
  if (!primary && !secondary) {
    return <span className='text-muted-foreground'>—</span>
  }
  return (
    <div className='flex min-w-0 flex-col'>
      <span className='truncate'>{primary ?? secondary}</span>
      {primary && secondary ? (
        <span className='truncate text-muted-foreground text-xs'>
          {secondary}
        </span>
      ) : null}
    </div>
  )
}

export function CrmRecordTable<T extends RecordRow>({
  title,
  total,
  rows,
  columns,
  selectedId,
  onSelect,
  search,
  onSearch,
  searchPlaceholder,
  filters,
  activeFilters,
  onNew,
  newLabel,
  options,
  isLoading,
  emptyLabel,
  checked,
  onCheckedChange,
}: {
  title: string
  total: number
  rows: T[]
  columns: RecordColumn<T>[]
  selectedId?: string | null
  onSelect: (id: string) => void
  search: string
  onSearch: (value: string) => void
  searchPlaceholder: string
  filters?: ReactNode
  activeFilters?: number
  onNew?: () => void
  newLabel?: string
  options?: ReactNode
  isLoading: boolean
  emptyLabel: string
  checked: Set<string>
  onCheckedChange: (next: Set<string>) => void
}) {
  const allChecked = rows.length > 0 && rows.every((row) => checked.has(row.id))
  const toggle = (id: string, on: boolean) => {
    const next = new Set(checked)
    if (on) next.add(id)
    else next.delete(id)
    onCheckedChange(next)
  }

  return (
    <div className='flex h-full min-h-0 flex-col'>
      <div className='flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-3'>
        <h2 className='font-heading font-semibold text-lg'>{title}</h2>
        <span className='rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[11px] text-primary'>
          {total}
        </span>
        <div className='relative ml-2 min-w-48 flex-1'>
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
                  size='sm'
                  aria-label='Filtrar'
                  className='relative gap-1.5'
                >
                  <SteelIcon icon={FilterIcon} strokeWidth={2} />
                  {activeFilters ? (
                    <span className='text-xs'>{activeFilters}</span>
                  ) : null}
                </Button>
              }
            />
            <PopoverContent align='end' className='w-64'>
              <div className='grid gap-3'>{filters}</div>
            </PopoverContent>
          </Popover>
        ) : null}
        {options}
        {onNew ? (
          <Button size='sm' onClick={onNew}>
            <SteelIcon icon={PlusSignIcon} strokeWidth={2} />
            {newLabel}
          </Button>
        ) : null}
      </div>
      <div className='min-h-0 flex-1 overflow-auto'>
        {isLoading ? (
          <div className='space-y-2 p-4'>
            {['a', 'b', 'c', 'd', 'e', 'f'].map((key) => (
              <Skeleton key={key} className='h-12 w-full' />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className='p-8 text-center text-muted-foreground text-sm'>
            {emptyLabel}
          </p>
        ) : (
          <Table>
            <TableHeader className='sticky top-0 z-10 bg-background'>
              <TableRow>
                <TableHead className='w-10 pl-4'>
                  <Checkbox
                    aria-label='Selecionar todos'
                    checked={allChecked}
                    onCheckedChange={(on) =>
                      onCheckedChange(
                        on ? new Set(rows.map((row) => row.id)) : new Set(),
                      )
                    }
                  />
                </TableHead>
                {columns.map((column) => (
                  <TableHead
                    key={column.key}
                    className={cn(
                      'font-mono text-[11px] uppercase tracking-wide',
                      column.className,
                    )}
                  >
                    {column.header}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={row.id === selectedId ? 'selected' : undefined}
                  className='cursor-pointer'
                  onClick={() => onSelect(row.id)}
                >
                  <TableCell
                    className='pl-4'
                    onClick={(event) => event.stopPropagation()}
                  >
                    <Checkbox
                      aria-label={`Selecionar ${row.name}`}
                      checked={checked.has(row.id)}
                      onCheckedChange={(on) => toggle(row.id, !!on)}
                    />
                  </TableCell>
                  {columns.map((column) => (
                    <TableCell key={column.key} className={column.className}>
                      {column.cell(row)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  )
}

export function RecordNameCell({
  name,
  avatarUrl,
}: {
  name: string
  avatarUrl?: string | null
}) {
  return (
    <div className='flex min-w-0 items-center gap-2.5'>
      <RecordAvatar name={name} src={avatarUrl} className='size-8' />
      <span className='truncate font-medium'>{name}</span>
    </div>
  )
}
