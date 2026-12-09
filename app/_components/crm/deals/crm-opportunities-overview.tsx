'use client'

import {
  ChartLineData01Icon,
  CheckmarkCircle02Icon,
  PackageIcon,
  TargetDollarIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { CrmBarChart } from '@/app/_components/crm/section/crm-bar-chart'
import { CrmDashboardCard } from '@/app/_components/crm/section/crm-dashboard-parts'
import { CrmMetricCard } from '@/app/_components/crm/section/crm-metric-card'
import { Skeleton } from '@/components/ui/skeleton'
import { useCrmResourceList } from '@/src/hooks/use-crm-resource-list'
import { useCrmWorkspaceLookups } from '@/src/hooks/use-crm-workspace-lookups'
import type { CrmOpportunityDTO } from '@/types/crm-opportunity'
import type { CrmProductDTO } from '@/types/crm-product'

const money = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
})

/** Mini dashboard for Oportunidades: pipeline value, forecast and the top deals. */
export function CrmOpportunitiesOverview({
  workspaceId,
  base,
}: {
  workspaceId: string
  base: string
}) {
  const opportunities = useCrmResourceList<CrmOpportunityDTO>(
    workspaceId,
    'opportunities',
  )
  const products = useCrmResourceList<CrmProductDTO>(workspaceId, 'products')
  const { lookups } = useCrmWorkspaceLookups(workspaceId, ['stages'])

  if (opportunities.isLoading) {
    return (
      <div className='mx-auto w-full max-w-6xl space-y-4 p-6'>
        <Skeleton className='h-28 w-full rounded-xl' />
        <Skeleton className='h-72 w-full rounded-xl' />
      </div>
    )
  }

  const all = opportunities.items
  const won = all.filter((item) => item.wonAt)
  const open = all.filter((item) => !item.wonAt)
  const amountOf = (item: CrmOpportunityDTO) => item.amount ?? 0
  const pipeline = open.reduce((sum, item) => sum + amountOf(item), 0)
  const forecast = open.reduce(
    (sum, item) => sum + amountOf(item) * ((item.probability ?? 0) / 100),
    0,
  )
  const wonTotal = won.reduce((sum, item) => sum + amountOf(item), 0)

  const byStage = new Map<string, number>()
  for (const item of open) {
    byStage.set(item.stageId, (byStage.get(item.stageId) ?? 0) + amountOf(item))
  }
  const stageBars = [...byStage.entries()].map(([stageId, value], index) => ({
    key: `stage${index}`,
    label: lookups.maps.stages[stageId] ?? 'Etapa',
    value,
  }))
  const top = [...open].sort((a, b) => amountOf(b) - amountOf(a)).slice(0, 6)
  const activeProducts = products.items.filter((item) => item.active).length

  return (
    <div className='mx-auto w-full max-w-6xl space-y-6 p-6'>
      <div className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
        <CrmMetricCard
          icon={TargetDollarIcon}
          label='Em negociação'
          value={money.format(pipeline)}
          hint={`${open.length} oportunidades abertas`}
        />
        <CrmMetricCard
          icon={ChartLineData01Icon}
          label='Previsão ponderada'
          value={money.format(forecast)}
          hint='Valor × probabilidade'
        />
        <CrmMetricCard
          icon={CheckmarkCircle02Icon}
          label='Ganhas'
          value={money.format(wonTotal)}
          hint={`${won.length} oportunidades`}
        />
        <CrmMetricCard
          icon={PackageIcon}
          label='Produtos e serviços'
          value={activeProducts}
          hint={`${products.items.length} no catálogo`}
        />
      </div>

      <div className='grid gap-4 lg:grid-cols-5'>
        <CrmDashboardCard
          title='Valor por etapa do funil'
          className='lg:col-span-3'
          action={
            <Link
              href={`${base}/settings/pipelines`}
              className='text-muted-foreground text-xs hover:text-foreground'
            >
              Configurar funis
            </Link>
          }
        >
          {stageBars.length > 0 ? (
            <CrmBarChart data={stageBars} valueLabel='Valor (R$)' />
          ) : (
            <p className='py-20 text-center text-muted-foreground text-sm'>
              Nenhuma oportunidade aberta.
            </p>
          )}
        </CrmDashboardCard>

        <CrmDashboardCard
          title='Maiores oportunidades'
          className='lg:col-span-2'
          action={
            <Link
              href={`${base}/forecast`}
              className='text-muted-foreground text-xs hover:text-foreground'
            >
              Previsão de vendas
            </Link>
          }
        >
          {top.length === 0 ? (
            <p className='py-12 text-center text-muted-foreground text-sm'>
              Nada por aqui ainda.
            </p>
          ) : (
            <ul className='divide-y divide-border/60'>
              {top.map((item) => (
                <li
                  key={item.id}
                  className='flex items-center justify-between gap-3 py-2.5'
                >
                  <div className='min-w-0'>
                    <p className='truncate font-medium text-sm'>{item.name}</p>
                    <p className='truncate text-muted-foreground text-xs'>
                      {lookups.maps.stages[item.stageId] ?? 'Etapa'}
                    </p>
                  </div>
                  <span className='shrink-0 font-medium text-sm tabular-nums'>
                    {money.format(amountOf(item))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CrmDashboardCard>
      </div>
    </div>
  )
}
