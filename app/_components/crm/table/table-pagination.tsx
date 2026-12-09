'use client'

import {
  ArrowLeft01Icon,
  ArrowLeftDoubleIcon,
  ArrowRight01Icon,
  ArrowRightDoubleIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { TablePaginationState } from './use-table-pagination'

export function TablePagination({
  selectedCount,
  totalCount,
  selectionLabel = 'linha(s) selecionada(s).',
  hideEmptySelection = false,
  pageIndex,
  pageCount,
  pageSize,
  pageSizes,
  onPageSizeChange,
  onPageChange,
  hidePageSize = false,
}: {
  selectedCount: number
  totalCount: number
  selectionLabel?: string
  hideEmptySelection?: boolean
  /** Zero-based. */
  pageIndex: number
  pageCount: number
  pageSize: number
  pageSizes: number[]
  onPageSizeChange: (size: number) => void
  onPageChange: (index: number) => void
  /** For lists paged by the server, where the page size is fixed. */
  hidePageSize?: boolean
}) {
  const lastIndex = Math.max(pageCount - 1, 0)
  const canPrevious = pageIndex > 0
  const canNext = pageIndex < lastIndex
  return (
    <div className='flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-4 py-2 text-muted-foreground text-xs'>
      {hideEmptySelection && selectedCount === 0 ? null : (
        <div className='hidden lg:block'>
          <span className='font-medium text-foreground tabular-nums'>
            {selectedCount}
          </span>{' '}
          de <span className='tabular-nums'>{totalCount}</span> {selectionLabel}
        </div>
      )}
      <div className='ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-2'>
        {hidePageSize ? null : (
          <Select
            value={`${pageSize}`}
            onValueChange={(value) => onPageSizeChange(Number(value))}
          >
            <SelectTrigger
              size='sm'
              aria-label='Linhas por página'
              className='w-16'
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {pageSizes.map((size) => (
                <SelectItem key={size} value={`${size}`}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <span>
          Página {pageIndex + 1} de {pageCount || 1}
        </span>
        <div className='flex items-center gap-0.5'>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label='Primeira página'
            onClick={() => onPageChange(0)}
            disabled={!canPrevious}
          >
            <SteelIcon icon={ArrowLeftDoubleIcon} strokeWidth={2} />
          </Button>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label='Página anterior'
            onClick={() => onPageChange(pageIndex - 1)}
            disabled={!canPrevious}
          >
            <SteelIcon icon={ArrowLeft01Icon} strokeWidth={2} />
          </Button>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label='Próxima página'
            onClick={() => onPageChange(pageIndex + 1)}
            disabled={!canNext}
          >
            <SteelIcon icon={ArrowRight01Icon} strokeWidth={2} />
          </Button>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label='Última página'
            onClick={() => onPageChange(lastIndex)}
            disabled={!canNext}
          >
            <SteelIcon icon={ArrowRightDoubleIcon} strokeWidth={2} />
          </Button>
        </div>
      </div>
    </div>
  )
}

/** Footer for lists paged with `useTablePagination`; hidden for short lists. */
export function PagedTableFooter({
  pagination,
}: {
  pagination: Omit<TablePaginationState<unknown>, 'pageRows'>
}) {
  if (!pagination.show) return null
  return (
    <TablePagination
      selectedCount={0}
      totalCount={pagination.totalCount}
      hideEmptySelection
      pageIndex={pagination.pageIndex}
      pageCount={pagination.pageCount}
      pageSize={pagination.pageSize}
      pageSizes={pagination.pageSizes}
      onPageSizeChange={pagination.onPageSizeChange}
      onPageChange={pagination.onPageChange}
    />
  )
}
