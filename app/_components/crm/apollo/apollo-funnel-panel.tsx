'use client'

import { Button } from '@/components/ui/button'
import { notify } from '@/lib/notify'
import { useCrmApolloFunnel } from '@/src/hooks/use-crm-apollo'
import type { ApolloSearchFiltersDTO } from '@/src/schemas/crm-apollo.schema'
import { APOLLO_ADJUSTMENTS } from './apollo-funnel-actions'

/**
 * Where the search loses people: the total after each filter (0 credits, on
 * demand) and one-click adjustments that rerun the search.
 */
export function ApolloFunnelPanel({
  workspaceId,
  filters,
  disabled,
  onAdjust,
}: {
  workspaceId: string
  filters: ApolloSearchFiltersDTO
  disabled: boolean
  onAdjust: (next: ApolloSearchFiltersDTO) => void
}) {
  const funnel = useCrmApolloFunnel(workspaceId)
  const steps = funnel.data?.steps ?? []

  return (
    <div className='flex flex-col gap-2 rounded-lg border p-3'>
      <div className='flex flex-wrap items-center gap-2'>
        <span className='font-medium text-sm'>Ajustar a busca</span>
        {APOLLO_ADJUSTMENTS.map((adjustment) => {
          const next = adjustment.apply(filters)
          return (
            <Button
              key={adjustment.id}
              type='button'
              size='sm'
              variant='outline'
              title={adjustment.hint}
              disabled={disabled || !next}
              onClick={() => next && onAdjust(next)}
            >
              {adjustment.label}
            </Button>
          )
        })}
        <Button
          type='button'
          size='sm'
          variant='ghost'
          disabled={disabled || funnel.isPending}
          onClick={() =>
            funnel.mutate(
              { filters },
              { onError: (error) => notify.error(error.message) },
            )
          }
        >
          {funnel.isPending ? 'Contando…' : 'Ver funil dos filtros'}
        </Button>
      </div>
      {steps.length > 0 ? (
        <ol className='flex flex-col gap-1 text-sm'>
          {steps.map((step) => (
            <li key={step.label} className='flex justify-between gap-4'>
              <span>{step.label}</span>
              <span className='text-muted-foreground'>
                {step.totalEntries.toLocaleString('pt-BR')} pessoas
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  )
}
