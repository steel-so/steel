import type { ReactNode } from 'react'
import {
  asAddress,
  dateFmt,
  type GridColumn,
  moneyFmt,
  parseDateValue,
} from '@/app/_components/crm/table/grid'
import { cn } from '@/lib/utils'
import type { Lookups } from '@/src/hooks/use-crm-workspace-lookups'
import type { RecordColumn, RecordSortValue } from './crm-record-table'

type Row = Record<string, unknown>

function isBlank(value: unknown): boolean {
  return (
    value == null ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  )
}

/** The comparable value of a cell, or null when it is empty. */
function gridSortValue(
  column: GridColumn,
  row: Row,
  lookups: Lookups,
): RecordSortValue {
  const value = row[column.key]
  if (isBlank(value)) return null
  switch (column.kind) {
    case 'number':
    case 'money':
      return Number(value)
    case 'boolean':
      return value ? 1 : 0
    case 'date':
    case 'readonly-date':
      return parseDateValue(value, column.dateOnly)
    case 'relation':
      return column.relationKind
        ? (lookups.maps[column.relationKind][String(value)] ?? null)
        : null
    case 'select':
      return (
        column.options?.find((option) => option.value === value)?.label ??
        String(value)
      )
    case 'tags':
      return Array.isArray(value) ? value.join(', ') : String(value)
    case 'address': {
      const address = asAddress(value)
      return address
        ? [address.city, address.state, address.zipCode]
            .filter(Boolean)
            .join(' ')
        : null
    }
    case 'richtext':
    case 'emailhtml':
      return String(value)
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    default:
      return String(value)
  }
}

function formatSortValue(value: RecordSortValue): string {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : dateFmt.format(value)
  }
  return value === null || value === undefined ? '' : String(value)
}

function Empty() {
  return <span className='text-muted-foreground/60'>—</span>
}

function gridCell(column: GridColumn, row: Row, lookups: Lookups): ReactNode {
  if (column.renderCell) return column.renderCell(row)
  const value = row[column.key]
  if (column.kind === 'boolean') return value ? 'Sim' : 'Não'
  if (isBlank(value)) return <Empty />
  const sortValue = gridSortValue(column, row, lookups)
  if (column.kind === 'select' && column.optionStyles?.[String(value)]) {
    return (
      <span
        className={cn(
          'inline-flex items-center rounded-full px-2 py-0.5 font-medium text-xs',
          column.optionStyles[String(value)],
        )}
      >
        {formatSortValue(sortValue)}
      </span>
    )
  }
  if (sortValue === null) return <Empty />
  if (column.kind === 'money') {
    return (
      <span className='tabular-nums'>{moneyFmt.format(Number(value))}</span>
    )
  }
  if (column.kind === 'number') {
    return (
      <span className='tabular-nums'>
        {Number(value).toLocaleString('pt-BR')}
      </span>
    )
  }
  return (
    <span className={cn('block truncate', column.primary && 'font-medium')}>
      {formatSortValue(sortValue)}
    </span>
  )
}

/**
 * Read-only record table columns from the declarative `GridColumn`s the old
 * grid used: same headers and kinds, every column sortable. Editing moves to
 * the record panel or the create dialog, which still take the `GridColumn`s.
 */
export function gridRecordColumns<T extends { id: string }>(
  columns: GridColumn[],
  lookups: Lookups,
): RecordColumn<T>[] {
  return columns.map((column) => ({
    key: column.key,
    header: column.header,
    className: column.primary ? 'min-w-48' : undefined,
    cell: (row) => gridCell(column, row as Row, lookups),
    sortValue: (row) => gridSortValue(column, row as Row, lookups),
  }))
}

/** True when any column's displayed value of `row` contains `term` (lower-case). */
export function gridRowMatches<T extends { id: string }>(
  columns: GridColumn[],
  lookups: Lookups,
  row: T,
  term: string,
): boolean {
  return columns.some((column) =>
    formatSortValue(gridSortValue(column, row as Row, lookups))
      .toLowerCase()
      .includes(term),
  )
}
