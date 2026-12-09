'use client'

import type { ReactNode } from 'react'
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

export type QueryStatus = 'loading' | 'retrying' | 'error' | 'ready'

export interface QueryStatusSource {
  data?: unknown
  isLoading: boolean
  isError: boolean
  isFetching: boolean
  failureCount: number
  failureReason?: unknown
  error: unknown
  refetch: () => unknown
}

/**
 * Where a query is for the screen: TanStack keeps `isLoading` true during the
 * whole retry chain, so `failureCount > 0` is what tells "still loading" from
 * "failing and trying again". Data already in hand always wins.
 */
export function getQueryStatus(query: QueryStatusSource): QueryStatus {
  if (query.data !== undefined) return 'ready'
  if (query.isError) return 'error'
  if (query.isLoading) return query.failureCount > 0 ? 'retrying' : 'loading'
  return 'ready'
}

/** Visible state while a failed query is being tried again. */
export function QueryRetryingNotice({
  reason,
  onRetry,
  className,
}: {
  reason: unknown
  onRetry: () => void
  className?: string
}) {
  const rateLimited = reason instanceof ApiError && reason.status === 429
  return (
    <div
      role='status'
      className={className ?? 'flex flex-wrap items-center gap-3 p-4'}
    >
      <p className='text-muted-foreground text-sm'>
        {rateLimited
          ? 'Muitas requisições em pouco tempo. Tentando de novo...'
          : 'Não foi possível carregar. Tentando de novo...'}
      </p>
      <Button size='sm' variant='outline' onClick={onRetry}>
        Tentar de novo
      </Button>
    </div>
  )
}

/**
 * Renders the skeleton while a query loads, the retry notice (with a manual
 * button) as soon as it starts failing, the error state once it gave up, and
 * the children when data is there. Never nothing.
 */
export function QueryStatusView({
  query,
  skeleton,
  fallback,
  children,
  className,
}: {
  query: QueryStatusSource
  skeleton: ReactNode
  fallback?: string
  children: ReactNode
  className?: string
}) {
  const status = getQueryStatus(query)
  if (status === 'ready') return <>{children}</>
  if (status === 'error') {
    return (
      <QueryErrorState
        error={query.error}
        retrying={query.isFetching}
        onRetry={() => query.refetch()}
        fallback={fallback}
        className={className}
      />
    )
  }
  return (
    <>
      {status === 'retrying' ? (
        <QueryRetryingNotice
          reason={query.failureReason}
          onRetry={() => query.refetch()}
          className={className}
        />
      ) : null}
      {skeleton}
    </>
  )
}

/** The body row of a table while its query loads, retries or failed. */
export function TableQueryStateRow({
  query,
  colSpan,
  fallback,
}: {
  query: QueryStatusSource
  colSpan: number
  fallback: string
}) {
  if (getQueryStatus(query) === 'ready') return null
  return (
    <TableRow>
      <TableCell colSpan={colSpan}>
        <QueryStatusView
          query={query}
          fallback={fallback}
          className='space-y-2 py-2'
          skeleton={<Skeleton className='h-8 w-full' />}
        >
          {null}
        </QueryStatusView>
      </TableCell>
    </TableRow>
  )
}
