'use client'

import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  MoreHorizontalIcon,
  PlusSignIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import {
  type KeyboardEvent,
  type ReactNode,
  useMemo,
  useRef,
  useState,
} from 'react'
import { TableNoResults } from '@/app/_components/crm/table/table-no-results'
import { TablePagination } from '@/app/_components/crm/table/table-pagination'
import { TABLE_HEADER_CLASS } from '@/app/_components/crm/table/table-style'
import {
  nextSort,
  type TableSort,
  TableToolbar,
  type TableToolbarAnchors,
} from '@/app/_components/crm/table/table-toolbar'
import { useHorizontalWheelScroll } from '@/app/_components/crm/table/use-horizontal-wheel-scroll'
import {
  TABLE_PAGE_SIZES,
  useTablePagination,
} from '@/app/_components/crm/table/use-table-pagination'
import { useCan } from '@/app/_components/workspace/workspace-permissions'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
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

export const RECORD_PAGE_SIZES = TABLE_PAGE_SIZES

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

type RecordRow = { id: string }

/** One entry of a row's "Ações" menu. */
export type RecordRowAction<T> = {
  key: string
  label: string
  onSelect: (row: T) => void
  destructive?: boolean
}

const NO_ROWS_CHECKED: ReadonlySet<string> = new Set()

/** Accessible name of a row: its `name`, else its id. */
function defaultRowLabel(row: RecordRow): string {
  const name = (row as { name?: unknown }).name
  return typeof name === 'string' && name ? name : row.id
}

function RecordRowActions<T>({
  row,
  label,
  actions,
}: {
  row: T
  label: string
  actions: RecordRowAction<T>[]
}) {
  if (actions.length === 0) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={`Ações de ${label}`}
          />
        }
      >
        <SteelIcon icon={MoreHorizontalIcon} strokeWidth={2} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        {actions.map((action) => (
          <DropdownMenuItem
            key={action.key}
            variant={action.destructive ? 'destructive' : 'default'}
            onClick={() => action.onSelect(row)}
          >
            {action.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Wires the selection bar's "Excluir" to the resource's DELETE endpoint. */
export type RecordBulkDelete = {
  workspaceId: string
  /** CRM route segment, e.g. `leads` or `people`. */
  resource: string
  noun: RecordNoun
  onDeleted: () => void
  /** Also adds "Excluir" to each row's "Ações" menu (single record). */
  rowDelete?: boolean
}

/** Anchors the CRM guided tours target on a table's toolbar. */
export const CRM_TABLE_TOUR_ANCHORS: TableToolbarAnchors = {
  search: { 'data-tour': 'crm-table-search' },
  filter: { 'data-tour': 'crm-table-filter' },
  sort: { 'data-tour': 'crm-table-sort' },
  new: { 'data-tour': 'crm-table-new' },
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
  onOpen,
  rowLabel = defaultRowLabel,
  rowActions,
  search,
  onSearch,
  searchPlaceholder,
  filters,
  activeFilters,
  chips,
  onNew,
  newLabel,
  primary,
  options,
  onClearFilters,
  isLoading,
  emptyLabel,
  emptyState,
  alternateView,
  error,
  retrying,
  onRetry,
  serverPaging,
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
  /** Row click opens the record side panel (Leads, Contatos, Clientes). */
  onSelect?: (id: string) => void
  /**
   * Row click (or Enter on the focused row) hands over the whole row, for
   * screens that navigate or open their own dialog instead of a panel.
   * Wins over `onSelect`; without either the rows are not clickable.
   */
  onOpen?: (row: T) => void
  /** Accessible name of a row in its checkbox and actions menu; defaults to `name`. */
  rowLabel?: (row: T) => string
  /** Entries of the trailing "Ações" menu; the column is absent when omitted. */
  rowActions?: (row: T) => RecordRowAction<T>[]
  search: string
  onSearch: (value: string) => void
  searchPlaceholder: string
  filters?: ReactNode
  activeFilters?: number
  /** Row of active-filter chips under the toolbar. */
  chips?: ReactNode
  onNew?: () => void
  newLabel?: string
  /** Replaces the "Novo" button, for flows that need their own trigger. */
  primary?: ReactNode
  /** Secondary toolbar actions: import, export, view switches. */
  options?: ReactNode
  /** Resets search and filters; defaults to clearing the search. */
  onClearFilters?: () => void
  isLoading: boolean
  emptyLabel: string
  /** Replaces `emptyLabel` when the list is empty, e.g. with a call to action. */
  emptyState?: ReactNode
  /** Replaces the table and its footer (kanban, cards); the toolbar stays. */
  alternateView?: ReactNode
  /** Load failure message; shows a retry state instead of the empty hint. */
  error?: string | null
  /** True while a rate-limited request is being tried again. */
  retrying?: boolean
  onRetry?: () => void
  /** For lists paged by the API: `rows` is one page and the footer drives `onPageChange`. */
  serverPaging?: {
    /** One-based. */
    page: number
    pageSize: number
    total: number
    onPageChange: (page: number) => void
  }
  /** Row selection; without both props the table has no checkbox column. */
  checked?: Set<string>
  onCheckedChange?: (next: Set<string>) => void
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
  const scrollRef = useRef<HTMLDivElement>(null)
  useHorizontalWheelScroll(scrollRef)
  const [confirmIds, setConfirmIds] = useState<string[] | null>(null)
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
  const pagination = useTablePagination(
    sortedRows,
    title,
    `${search}|${activeFilters ?? 0}`,
  )
  const serverPageCount = serverPaging
    ? Math.max(Math.ceil(serverPaging.total / serverPaging.pageSize), 1)
    : 0
  const pageRows = serverPaging ? sortedRows : pagination.pageRows
  const showPagination = serverPaging ? serverPageCount > 1 : pagination.show
  const selectable = checked !== undefined && onCheckedChange !== undefined
  const checkedIds = checked ?? NO_ROWS_CHECKED
  const allChecked =
    pageRows.length > 0 && pageRows.every((row) => checkedIds.has(row.id))
  const updateChecked = (next: Set<string>) => onCheckedChange?.(next)
  const toggle = (id: string, on: boolean) => {
    const next = new Set(checkedIds)
    if (on) next.add(id)
    else next.delete(id)
    updateChecked(next)
  }

  const selectedIds = rows
    .filter((row) => checkedIds.has(row.id))
    .map((r) => r.id)
  const mayDelete = Boolean(bulkDelete && canDelete)
  const menuActions = (row: T): RecordRowAction<T>[] => [
    ...(rowActions?.(row) ?? []),
    ...(mayDelete && bulkDelete?.rowDelete
      ? [
          {
            key: 'delete',
            label: 'Excluir',
            destructive: true,
            onSelect: (target: T) => setConfirmIds([target.id]),
          },
        ]
      : []),
  ]
  const hasRowMenu = Boolean(rowActions ?? (mayDelete && bulkDelete?.rowDelete))
  const openRow = (row: T) => {
    if (onOpen) onOpen(row)
    else onSelect?.(row.id)
  }
  const clickable = Boolean(onOpen ?? onSelect)
  const onRowKeyDown = (event: KeyboardEvent, row: T) => {
    if (event.key !== 'Enter' || event.target !== event.currentTarget) return
    openRow(row)
  }

  const confirmDelete = async () => {
    if (!bulkDelete || !confirmIds) return
    setDeleting(true)
    const result = await deleteCrmResources(
      bulkDelete.workspaceId,
      bulkDelete.resource,
      confirmIds,
    )
    setDeleting(false)
    setConfirmIds(null)
    const remaining = new Set(checkedIds)
    for (const id of result.deleted) remaining.delete(id)
    updateChecked(remaining)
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
          primary ??
          (onNew ? (
            <Button size='sm' onClick={onNew} {...tourAnchors?.new}>
              <SteelIcon icon={PlusSignIcon} strokeWidth={2} />
              {newLabel}
            </Button>
          ) : null)
        }
      />
      {chips}
      {selectable && selectedIds.length > 0 ? (
        <RecordSelectionBar
          count={selectedIds.length}
          noun={
            bulkDelete?.noun ?? { singular: 'registro', plural: 'registros' }
          }
          onClear={() => updateChecked(new Set())}
          onDelete={mayDelete ? () => setConfirmIds(selectedIds) : undefined}
        />
      ) : null}
      {bulkDelete ? (
        <RecordDeleteDialog
          open={confirmIds !== null}
          onOpenChange={(open) => {
            if (!open) setConfirmIds(null)
          }}
          count={confirmIds?.length ?? 0}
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
      <div
        ref={scrollRef}
        {...tourAnchors?.board}
        className='min-h-0 flex-1 overflow-auto'
      >
        {alternateView ? (
          alternateView
        ) : isLoading ? (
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
          (emptyState ?? (
            <p className='p-8 text-center text-muted-foreground text-sm'>
              {emptyLabel}
            </p>
          ))
        ) : (
          <Table>
            <TableHeader className={TABLE_HEADER_CLASS}>
              <TableRow>
                {selectable ? (
                  <TableHead className='w-10 pl-4'>
                    <Checkbox
                      aria-label='Selecionar todos da página'
                      checked={allChecked}
                      onCheckedChange={(on) => {
                        const next = new Set(checkedIds)
                        for (const row of pageRows) {
                          if (on) next.add(row.id)
                          else next.delete(row.id)
                        }
                        updateChecked(next)
                      }}
                    />
                  </TableHead>
                ) : null}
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
                {hasRowMenu ? (
                  <TableHead className='w-10 pr-4'>
                    <span className='sr-only'>Ações</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageRows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={row.id === selectedId ? 'selected' : undefined}
                  className={clickable ? 'cursor-pointer' : undefined}
                  tabIndex={onOpen ? 0 : undefined}
                  onClick={clickable ? () => openRow(row) : undefined}
                  onKeyDown={
                    onOpen ? (event) => onRowKeyDown(event, row) : undefined
                  }
                >
                  {selectable ? (
                    <TableCell
                      className='pl-4'
                      onClick={(event) => event.stopPropagation()}
                    >
                      <Checkbox
                        aria-label={`Selecionar ${rowLabel(row)}`}
                        checked={checkedIds.has(row.id)}
                        onCheckedChange={(on) => toggle(row.id, !!on)}
                      />
                    </TableCell>
                  ) : null}
                  {columns.map((column) => (
                    <TableCell key={column.key} className={column.className}>
                      {column.cell(row)}
                    </TableCell>
                  ))}
                  {hasRowMenu ? (
                    <TableCell
                      className='pr-4'
                      onClick={(event) => event.stopPropagation()}
                    >
                      <RecordRowActions
                        row={row}
                        label={rowLabel(row)}
                        actions={menuActions(row)}
                      />
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
      {showPagination && !alternateView && !isLoading && rows.length > 0 ? (
        <TablePagination
          selectedCount={selectedIds.length}
          totalCount={serverPaging ? serverPaging.total : rows.length}
          selectionLabel='selecionado(s)'
          hideEmptySelection
          pageIndex={
            serverPaging ? serverPaging.page - 1 : pagination.pageIndex
          }
          pageCount={serverPaging ? serverPageCount : pagination.pageCount}
          pageSize={serverPaging ? serverPaging.pageSize : pagination.pageSize}
          pageSizes={
            serverPaging ? [serverPaging.pageSize] : pagination.pageSizes
          }
          hidePageSize={serverPaging !== undefined}
          onPageSizeChange={pagination.onPageSizeChange}
          onPageChange={(index) =>
            serverPaging
              ? serverPaging.onPageChange(index + 1)
              : pagination.onPageChange(index)
          }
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
