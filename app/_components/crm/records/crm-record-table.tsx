'use client'

import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  PlusSignIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { TableNoResults } from '@/app/_components/crm/table/table-no-results'
import { TablePagination } from '@/app/_components/crm/table/table-pagination'
import { TABLE_HEADER_CLASS } from '@/app/_components/crm/table/table-style'
import {
  nextSort,
  type TableSort,
  TableToolbar,
  type TableToolbarAnchors,
} from '@/app/_components/crm/table/table-toolbar'
import { useCan } from '@/app/_components/workspace/workspace-permissions'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import { deleteCrmResources } from '@/src/hooks/use-crm-resource-list'
import { CRM_ROUTE_RESOURCE } from '@/src/lib/permissions'
import { clampScore } from './crm-lead-temperature'
import { RecordDeleteDialog, type RecordNoun } from './crm-record-delete-dialog'
import { RecordAvatar } from './crm-record-list'

export type RecordSortValue = string | number | Date | null | undefined

export type RecordColumn<T> = {
  key: string
  header: string
  className?: string
  cell: (row: T) => ReactNode
  /** Makes the column sortable: the value rows are compared by. */
  sortValue?: (row: T) => RecordSortValue
}

export const RECORD_PAGE_SIZES = [10, 25, 50, 100]
const DEFAULT_PAGE_SIZE = 25

const pageSizeKey = (title: string) => `crm-table-page-size:${title}`

function readPageSize(title: string): number {
  try {
    const stored = Number(window.localStorage.getItem(pageSizeKey(title)))
    return RECORD_PAGE_SIZES.includes(stored) ? stored : DEFAULT_PAGE_SIZE
  } catch {
    return DEFAULT_PAGE_SIZE
  }
}

const collator = new Intl.Collator('pt-BR', {
  numeric: true,
  sensitivity: 'base',
})

function comparable(value: RecordSortValue): string | number | null {
  if (value instanceof Date) {
    const time = value.getTime()
    return Number.isNaN(time) ? null : time
  }
  if (value === undefined || value === '') return null
  return value
}

/** Stable sort; empty values always go last, whatever the direction. */
export function sortRecords<T>(
  rows: T[],
  column: RecordColumn<T> | undefined,
  direction: 'asc' | 'desc',
): T[] {
  const read = column?.sortValue
  if (!read) return rows
  const sign = direction === 'asc' ? 1 : -1
  return rows
    .map((row, index) => ({ row, index, value: comparable(read(row)) }))
    .sort((a, b) => {
      if (a.value === null || b.value === null) {
        if (a.value === b.value) return a.index - b.index
        return a.value === null ? 1 : -1
      }
      const order =
        typeof a.value === 'number' && typeof b.value === 'number'
          ? a.value - b.value
          : collator.compare(String(a.value), String(b.value))
      return order === 0 ? a.index - b.index : order * sign
    })
    .map((entry) => entry.row)
}

type RecordRow = { id: string; name: string; avatarUrl?: string | null }

/** Wires the selection bar's "Excluir" to the resource's DELETE endpoint. */
export type RecordBulkDelete = {
  workspaceId: string
  /** CRM route segment, e.g. `leads` or `people`. */
  resource: string
  noun: RecordNoun
  onDeleted: () => void
}

function RecordSelectionBar({
  count,
  noun,
  onClear,
  onDelete,
}: {
  count: number
  noun: RecordNoun
  onClear: () => void
  onDelete?: () => void
}) {
  return (
    <div
      role='toolbar'
      aria-label='Ações da seleção'
      className='flex items-center gap-3 border-b bg-muted/40 px-4 py-2 text-sm'
    >
      <span className='font-medium'>
        {count} {count === 1 ? noun.singular : noun.plural}{' '}
        {count === 1 ? 'selecionado' : 'selecionados'}
      </span>
      <Button size='sm' variant='ghost' onClick={onClear}>
        Limpar seleção
      </Button>
      {onDelete ? (
        <Button
          size='sm'
          variant='destructive'
          className='ml-auto'
          onClick={onDelete}
        >
          Excluir
        </Button>
      ) : null}
    </div>
  )
}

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
  chips,
  onNew,
  newLabel,
  options,
  onClearFilters,
  isLoading,
  emptyLabel,
  error,
  retrying,
  onRetry,
  checked,
  onCheckedChange,
  tourAnchors,
  bulkDelete,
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
  /** Row of active-filter chips under the toolbar. */
  chips?: ReactNode
  onNew?: () => void
  newLabel?: string
  options?: ReactNode
  /** Resets search and filters; defaults to clearing the search. */
  onClearFilters?: () => void
  isLoading: boolean
  emptyLabel: string
  /** Load failure message; shows a retry state instead of the empty hint. */
  error?: string | null
  /** True while a rate-limited request is being tried again. */
  retrying?: boolean
  onRetry?: () => void
  checked: Set<string>
  onCheckedChange: (next: Set<string>) => void
  /** Guided-tour anchors for the toolbar parts and the table body. */
  tourAnchors?: TableToolbarAnchors
  /** Enables "Excluir" in the bar shown while rows are selected. */
  bulkDelete?: RecordBulkDelete
}) {
  const canDelete = useCan(
    bulkDelete
      ? (CRM_ROUTE_RESOURCE[bulkDelete.resource] ?? bulkDelete.resource)
      : '',
    'DELETE',
  )
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [sort, setSort] = useState<TableSort | null>(null)
  const sortableColumns = useMemo(
    () => columns.filter((column) => column.sortValue),
    [columns],
  )
  const sortedRows = useMemo(
    () =>
      sort
        ? sortRecords(
            rows,
            columns.find((column) => column.key === sort.key),
            sort.direction,
          )
        : rows,
    [rows, columns, sort],
  )
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [pageIndex, setPageIndex] = useState(0)
  useEffect(() => {
    setPageSize(readPageSize(title))
  }, [title])
  const resetKey = `${search}|${activeFilters ?? 0}|${rows.length}`
  const [seenResetKey, setSeenResetKey] = useState(resetKey)
  if (seenResetKey !== resetKey) {
    setSeenResetKey(resetKey)
    setPageIndex(0)
  }
  const pageCount = Math.max(Math.ceil(sortedRows.length / pageSize), 1)
  const currentPage = Math.min(pageIndex, pageCount - 1)
  const pageRows = useMemo(
    () =>
      sortedRows.slice(currentPage * pageSize, (currentPage + 1) * pageSize),
    [sortedRows, currentPage, pageSize],
  )
  const changePageSize = (size: number) => {
    setPageSize(size)
    setPageIndex(0)
    try {
      window.localStorage.setItem(pageSizeKey(title), String(size))
    } catch {
      // storage unavailable: the choice just lasts for this session
    }
  }
  const showPagination =
    pageCount > 1 || sortedRows.length > RECORD_PAGE_SIZES[0]
  const allChecked =
    pageRows.length > 0 && pageRows.every((row) => checked.has(row.id))
  const toggle = (id: string, on: boolean) => {
    const next = new Set(checked)
    if (on) next.add(id)
    else next.delete(id)
    onCheckedChange(next)
  }

  const selectedIds = rows.filter((row) => checked.has(row.id)).map((r) => r.id)

  const confirmDelete = async () => {
    if (!bulkDelete) return
    setDeleting(true)
    const result = await deleteCrmResources(
      bulkDelete.workspaceId,
      bulkDelete.resource,
      selectedIds,
    )
    setDeleting(false)
    setConfirmOpen(false)
    const remaining = new Set(checked)
    for (const id of result.deleted) remaining.delete(id)
    onCheckedChange(remaining)
    if (result.deleted.length > 0) {
      const { singular, plural } = bulkDelete.noun
      notify.success(
        result.deleted.length === 1
          ? `Excluído: 1 ${singular}`
          : `Excluídos: ${result.deleted.length} ${plural}`,
      )
      bulkDelete.onDeleted()
    }
    if (result.failed > 0) {
      notify.error(result.message, 'Não foi possível excluir alguns registros')
    }
  }

  return (
    <div className='flex h-full min-h-0 flex-col'>
      <TableToolbar
        className='border-b'
        title={title}
        count={total}
        search={search}
        onSearch={onSearch}
        searchPlaceholder={searchPlaceholder}
        filters={filters}
        activeFilters={activeFilters}
        sortOptions={sortableColumns.map((column) => ({
          key: column.key,
          label: column.header,
        }))}
        sort={sort}
        onSortChange={setSort}
        anchors={tourAnchors}
        actions={options}
        primary={
          onNew ? (
            <Button size='sm' onClick={onNew} {...tourAnchors?.new}>
              <SteelIcon icon={PlusSignIcon} strokeWidth={2} />
              {newLabel}
            </Button>
          ) : null
        }
      />
      {chips}
      {selectedIds.length > 0 ? (
        <RecordSelectionBar
          count={selectedIds.length}
          noun={
            bulkDelete?.noun ?? { singular: 'registro', plural: 'registros' }
          }
          onClear={() => onCheckedChange(new Set())}
          onDelete={
            bulkDelete && canDelete ? () => setConfirmOpen(true) : undefined
          }
        />
      ) : null}
      {bulkDelete ? (
        <RecordDeleteDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          count={selectedIds.length}
          noun={bulkDelete.noun}
          pending={deleting}
          onConfirm={() => void confirmDelete()}
        />
      ) : null}
      {retrying ? (
        <p className='px-4 py-2 text-muted-foreground text-xs' role='status'>
          Muitas requisições em pouco tempo. Tentando de novo…
        </p>
      ) : null}
      <div {...tourAnchors?.board} className='min-h-0 flex-1 overflow-auto'>
        {isLoading ? (
          <div className='space-y-2 p-4'>
            {['a', 'b', 'c', 'd', 'e', 'f'].map((key) => (
              <Skeleton key={key} className='h-12 w-full' />
            ))}
          </div>
        ) : error && rows.length === 0 ? (
          <div className='flex flex-col items-center gap-2 p-8 text-center'>
            <p className='text-muted-foreground text-sm'>{error}</p>
            {onRetry ? (
              <Button size='sm' onClick={onRetry}>
                Tentar de novo
              </Button>
            ) : null}
          </div>
        ) : rows.length === 0 && (search.trim() || activeFilters) ? (
          <TableNoResults onClear={onClearFilters ?? (() => onSearch(''))} />
        ) : rows.length === 0 ? (
          <p className='p-8 text-center text-muted-foreground text-sm'>
            {emptyLabel}
          </p>
        ) : (
          <Table>
            <TableHeader className={TABLE_HEADER_CLASS}>
              <TableRow>
                <TableHead className='w-10 pl-4'>
                  <Checkbox
                    aria-label='Selecionar todos da página'
                    checked={allChecked}
                    onCheckedChange={(on) => {
                      const next = new Set(checked)
                      for (const row of pageRows) {
                        if (on) next.add(row.id)
                        else next.delete(row.id)
                      }
                      onCheckedChange(next)
                    }}
                  />
                </TableHead>
                {columns.map((column) => (
                  <TableHead key={column.key} className={column.className}>
                    {column.sortValue ? (
                      <button
                        type='button'
                        onClick={() => setSort(nextSort(sort, column.key))}
                        className='-mx-1 inline-flex items-center gap-1 rounded px-1 outline-none hover:text-foreground'
                      >
                        {column.header}
                        {sort?.key === column.key ? (
                          <SteelIcon
                            icon={
                              sort.direction === 'asc'
                                ? ArrowUp01Icon
                                : ArrowDown01Icon
                            }
                            strokeWidth={2}
                            className='size-3'
                          />
                        ) : null}
                      </button>
                    ) : (
                      column.header
                    )}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageRows.map((row) => (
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
      {showPagination && !isLoading && rows.length > 0 ? (
        <TablePagination
          selectedCount={selectedIds.length}
          totalCount={rows.length}
          selectionLabel='selecionado(s)'
          hideEmptySelection
          pageIndex={currentPage}
          pageCount={pageCount}
          pageSize={pageSize}
          pageSizes={RECORD_PAGE_SIZES}
          onPageSizeChange={changePageSize}
          onPageChange={setPageIndex}
        />
      ) : null}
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
