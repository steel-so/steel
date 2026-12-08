'use client'

import { Input } from '@/components/ui/input'
import { notify } from '@/lib/notify'
import {
  setCrmOpportunityCloseDate,
  useCrmOpportunityCloseForecast,
} from '@/src/hooks/use-crm-close-forecast'

const moneyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 2,
})

const dateFmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' })

/**
 * Expected close date and weighted value of an opportunity, with the date
 * front and centre. A late-stage deal with no date gets a warning (never a
 * block) and an inline field to set it.
 */
export function CrmCloseForecastSummary({
  workspaceId,
  opportunityId,
  canEdit = true,
  onChanged,
}: {
  workspaceId: string
  opportunityId: string
  canEdit?: boolean
  onChanged?: () => void
}) {
  const { data, isLoading, refetch } = useCrmOpportunityCloseForecast(
    workspaceId,
    opportunityId,
  )

  if (isLoading && !data) {
    return <p className='text-muted-foreground text-sm'>Carregando previsão…</p>
  }
  if (!data) return null

  async function handleDate(value: string) {
    if (!value) return
    const result = await setCrmOpportunityCloseDate(
      workspaceId,
      opportunityId,
      new Date(`${value}T12:00:00`),
    )
    if (!result.ok) {
      notify.error(result.message ?? 'Não foi possível salvar a data.')
      return
    }
    await refetch()
    onChanged?.()
  }

  return (
    <div
      className='flex flex-col gap-2 rounded-lg border p-3'
      data-testid='close-forecast-summary'
    >
      <div className='flex items-start justify-between gap-3'>
        <div className='flex flex-col'>
          <span className='text-muted-foreground text-xs'>
            Fechamento previsto
          </span>
          <span className='font-semibold text-base'>
            {data.closeDate
              ? dateFmt.format(new Date(data.closeDate))
              : 'Sem data'}
          </span>
        </div>
        <div className='flex flex-col items-end'>
          <span className='text-muted-foreground text-xs'>
            Valor ponderado ({data.probability}%)
          </span>
          <span className='font-semibold text-base tabular-nums'>
            {moneyFmt.format(data.weightedAmount)}
          </span>
        </div>
      </div>

      {data.missingCloseDateWarning ? (
        <p
          role='alert'
          className='rounded-md bg-amber-500/10 px-2 py-1.5 text-amber-700 text-xs'
        >
          Esta oportunidade está em etapa avançada ({data.stageName}) e ainda
          não tem data de fechamento. Sem ela, o negócio fica fora da previsão.
        </p>
      ) : null}

      {canEdit && (!data.closeDate || data.missingCloseDateWarning) ? (
        <Input
          type='date'
          aria-label='Data de fechamento prevista'
          className='h-8 w-44'
          onChange={(e) => void handleDate(e.target.value)}
        />
      ) : null}
    </div>
  )
}
