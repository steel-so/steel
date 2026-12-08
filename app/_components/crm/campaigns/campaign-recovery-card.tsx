'use client'

import { Skeleton } from '@/components/ui/skeleton'
import { useCrmCampaignRecovery } from '@/src/hooks/use-crm-customer-campaigns'
import type { CrmCustomerRecoveryReasonDTO } from '@/types/crm-customer-campaign'
import { formatCampaignDate, percent } from './campaign-labels'

const REASON_LABEL: Record<CrmCustomerRecoveryReasonDTO, string> = {
  REACTIVATED: 'Voltou a ser ativo',
  WON_DEAL: 'Novo negócio ganho',
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className='min-w-0'>
      <p className='truncate text-muted-foreground text-xs'>{label}</p>
      <p className='font-semibold text-xl tabular-nums'>{value}</p>
    </div>
  )
}

/**
 * Customers recovered by a customers campaign: back to ACTIVE after entering
 * the campaign inactive, or a new won deal since they entered.
 */
export function CampaignRecoveryCard({
  workspaceId,
  campaignId,
}: {
  workspaceId: string
  campaignId: string
}) {
  const recovery = useCrmCampaignRecovery(workspaceId, campaignId)

  if (recovery.isLoading) return <Skeleton className='h-32 rounded-xl' />
  if (!recovery.data) return null
  const data = recovery.data

  return (
    <section
      aria-label='Clientes recuperados'
      className='flex flex-col gap-4 rounded-xl border p-4'
    >
      <div>
        <h2 className='font-medium text-sm'>Clientes recuperados</h2>
        <p className='text-muted-foreground text-xs'>
          Voltaram a ser ativos ou tiveram um novo negócio ganho depois de
          entrar na campanha.
        </p>
      </div>
      <div className='grid grid-cols-2 gap-4 sm:grid-cols-4'>
        <Figure label='Na campanha' value={String(data.enrolled)} />
        <Figure label='Estavam inativos' value={String(data.wereInactive)} />
        <Figure label='Recuperados' value={String(data.recovered)} />
        <Figure
          label='Taxa de recuperação'
          value={
            data.rate === null ? '—' : percent(data.recovered, data.enrolled)
          }
        />
      </div>
      <p className='text-muted-foreground text-xs'>
        {data.reactivated} reativado(s) · {data.wonDeal} com novo negócio ganho
      </p>
      {data.customers.length > 0 ? (
        <ul className='flex flex-col divide-y rounded-lg border text-sm'>
          {data.customers.slice(0, 10).map((customer) => (
            <li
              key={customer.customerId}
              className='flex flex-wrap items-center justify-between gap-2 px-3 py-2'
            >
              <span className='min-w-0 truncate font-medium'>
                {customer.name}
              </span>
              <span className='text-muted-foreground text-xs'>
                {customer.reasons
                  .map((reason) => REASON_LABEL[reason])
                  .join(' · ')}{' '}
                · {formatCampaignDate(customer.recoveredAt)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
