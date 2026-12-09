'use client'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { TableCell, TableRow } from '@/components/ui/table'
import { ApiError } from '@/src/hooks/_fetch'

function messageOf(error: unknown, fallback: string) {
  if (error instanceof ApiError && error.status === 429) {
    return 'Muitas requisições em pouco tempo. Aguarde alguns segundos e tente de novo.'
  }
  return error instanceof Error && error.message ? error.message : fallback
}

/** A list or panel whose query failed: what happened and a way to retry. */
export function QueryErrorState({
  error,
  onRetry,
  retrying = false,
  fallback = 'Não foi possível carregar.',
  className,
}: {
  error: unknown
  onRetry: () => void
  retrying?: boolean
  fallback?: string
  className?: string
}) {
  return (
    <div role='alert' className={className ?? 'space-y-2 p-6'}>
      <p className='text-destructive text-sm'>{messageOf(error, fallback)}</p>
      <Button size='sm' variant='outline' disabled={retrying} onClick={onRetry}>
        Tentar de novo
      </Button>
    </div>
  )
}

/** The body row of a table while its query loads or after it failed. */
export function TableQueryStateRow({
  query,
  colSpan,
  fallback,
}: {
  query: {
    isLoading: boolean
    isError: boolean
    isFetching: boolean
    error: unknown
    refetch: () => unknown
  }
  colSpan: number
  fallback: string
}) {
  if (query.isLoading) {
    return (
      <TableRow>
        <TableCell colSpan={colSpan}>
          <Skeleton className='h-8 w-full' />
        </TableCell>
      </TableRow>
    )
  }
  if (!query.isError) return null
  return (
    <TableRow>
      <TableCell colSpan={colSpan}>
        <QueryErrorState
          error={query.error}
          retrying={query.isFetching}
          onRetry={() => query.refetch()}
          fallback={fallback}
          className='space-y-2 py-2'
        />
      </TableCell>
    </TableRow>
  )
}
