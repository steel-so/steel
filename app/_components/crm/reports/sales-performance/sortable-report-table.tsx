'use client'

import {
  ArrowDown01Icon,
  ArrowUp01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'
import type { ReportColumn } from '@/src/lib/crm-reports/types'
import { formatReportValue } from './format'

type Row = Record<string, unknown>
export type SortDirection = 'asc' | 'desc'

export interface TableSort {
  key: string
  direction: SortDirection
}

/** Empty values always sink to the bottom, whichever way the column is sorted. */
export function sortRows(rows: Row[], sort: TableSort): Row[] {
  const factor = sort.direction === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const left = a[sort.key]
    const right = b[sort.key]
    const leftEmpty = left === null || left === undefined
    const rightEmpty = right === null || right === undefined
    if (leftEmpty || rightEmpty) {
      return leftEmpty === rightEmpty ? 0 : leftEmpty ? 1 : -1
    }
    if (typeof left === 'number' && typeof right === 'number') {
      return (left - right) * factor
    }
    return String(left).localeCompare(String(right), 'pt-BR') * factor
  })
}

export function SortableReportTable({
  label,
  columns,
  rows,
  initialSort = { key: 'rank', direction: 'asc' },
  rowHref,
  emptyMessage,
}: {
  label: string
  columns: ReportColumn[]
  rows: Row[]
  initialSort?: TableSort
  /** Drill-down link of the row's name (`undefined` = plain text). */
  rowHref?: (row: Row) => string | undefined
  emptyMessage: string
}) {
  const [sort, setSort] = useState<TableSort>(initialSort)
  const sorted = useMemo(() => sortRows(rows, sort), [rows, sort])

  function toggle(key: string) {
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: key === 'name' ? 'asc' : 'desc' },
    )
  }

  if (rows.length === 0) {
    return (
      <p className='py-8 text-center text-muted-foreground text-sm'>
        {emptyMessage}
      </p>
    )
  }

  return (
    <Table aria-label={label}>
      <TableHeader>
        <TableRow>
          {columns.map((column) => {
            const active = sort.key === column.key
            return (
              <TableHead
                key={column.key}
                aria-sort={
                  active
                    ? sort.direction === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none'
                }
                className={cn(column.format !== 'text' && 'text-right')}
              >
                <button
                  type='button'
                  onClick={() => toggle(column.key)}
                  className={cn(
                    'inline-flex items-center gap-1 font-medium hover:text-foreground',
                    active ? 'text-foreground' : 'text-muted-foreground',
                  )}
                >
                  {column.label}
                  {active ? (
                    <SteelIcon
                      icon={
                        sort.direction === 'asc'
                          ? ArrowUp01Icon
                          : ArrowDown01Icon
                      }
                      size={13}
                      strokeWidth={2}
                    />
                  ) : null}
                </button>
              </TableHead>
            )
          })}
        </TableRow>
      </TableHeader>
      <TableBody>
        {sorted.map((row, index) => {
          const href = rowHref?.(row)
          return (
            <TableRow
              key={String(row.userId ?? row.teamId ?? row.stage ?? index)}
            >
              {columns.map((column) => {
                const text = formatReportValue(row[column.key], column.format)
                return (
                  <TableCell
                    key={column.key}
                    className={cn(
                      column.format !== 'text' && 'text-right tabular-nums',
                      column.key === 'name' && 'font-medium',
                    )}
                  >
                    {column.key === 'name' && href ? (
                      <Link href={href} className='hover:underline'>
                        {text}
                      </Link>
                    ) : (
                      text
                    )}
                  </TableCell>
                )
              })}
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
