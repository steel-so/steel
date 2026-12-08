'use client'

import {
  ArrowDown01Icon,
  ArrowUp01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import {
  type DataTableItemLabel,
  DataTablePagination,
} from '@/components/ui/data-table/data-table-pagination'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'
import type { ReportColumn } from '@/src/lib/crm-reports/types'
import { formatReportValue } from './sales-performance/format'

type Row = Record<string, unknown>
export type SortDirection = 'asc' | 'desc'

export interface TableSort {
  key: string
  direction: SortDirection
}

export const REPORT_TABLE_PAGE_SIZE = 25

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

export interface ReportTableLink {
  columnKey: string
  /** `undefined` renders the cell as plain text. */
  href: (row: Row) => string | undefined
}

/** Sortable, paginated table of a report; the total row stays pinned below. */
export function ReportDataTable({
  label,
  columns,
  rows,
  totalRow,
  initialSort,
  link,
  emptyMessage,
  itemLabel,
  pageSize = REPORT_TABLE_PAGE_SIZE,
}: {
  label: string
  columns: ReportColumn[]
  rows: Row[]
  totalRow?: Row
  initialSort?: TableSort
  link?: ReportTableLink
  emptyMessage: string
  itemLabel?: DataTableItemLabel
  pageSize?: number
}) {
  const [sort, setSort] = useState<TableSort | null>(initialSort ?? null)
  const [page, setPage] = useState(1)
  const sorted = useMemo(
    () => (sort ? sortRows(rows, sort) : rows),
    [rows, sort],
  )
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize))
  const current = Math.min(page, pageCount)
  const visible = sorted.slice((current - 1) * pageSize, current * pageSize)

  function toggle(column: ReportColumn) {
    setPage(1)
    setSort((previous) =>
      previous?.key === column.key
        ? {
            key: column.key,
            direction: previous.direction === 'asc' ? 'desc' : 'asc',
          }
        : {
            key: column.key,
            direction: column.format === 'text' ? 'asc' : 'desc',
          },
    )
  }

  if (rows.length === 0) {
    return (
      <div className='rounded-lg border border-dashed py-10 text-center text-muted-foreground text-sm'>
        {emptyMessage}
      </div>
    )
  }

  return (
    <div className='flex flex-col gap-2'>
      <div className='overflow-x-auto rounded-lg border bg-card'>
        <Table aria-label={label}>
          <TableHeader>
            <TableRow>
              {columns.map((column) => {
                const active = sort?.key === column.key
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
                      onClick={() => toggle(column)}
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
            {visible.map((row, index) => {
              const href = link?.href(row)
              return (
                <TableRow
                  key={String(
                    row.campaignId ??
                      row.userId ??
                      row.teamId ??
                      row.stage ??
                      (current - 1) * pageSize + index,
                  )}
                >
                  {columns.map((column) => {
                    const text = formatReportValue(
                      row[column.key],
                      column.format,
                    )
                    return (
                      <TableCell
                        key={column.key}
                        className={cn(
                          column.format !== 'text' && 'text-right tabular-nums',
                          column.key === link?.columnKey && 'font-medium',
                        )}
                      >
                        {column.key === link?.columnKey && href ? (
                          <Link
                            href={href}
                            className='text-primary hover:underline'
                          >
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
          {totalRow ? (
            <TableFooter>
              <TableRow>
                {columns.map((column) => (
                  <TableCell
                    key={column.key}
                    className={cn(
                      'font-medium',
                      column.format !== 'text' && 'text-right tabular-nums',
                    )}
                  >
                    {formatReportValue(totalRow[column.key], column.format)}
                  </TableCell>
                ))}
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </div>
      {rows.length > pageSize ? (
        <DataTablePagination
          page={current}
          pageSize={pageSize}
          total={rows.length}
          onPageChange={setPage}
          itemLabel={itemLabel}
        />
      ) : null}
    </div>
  )
}
