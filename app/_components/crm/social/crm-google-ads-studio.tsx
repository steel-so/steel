'use client'

import {
  Analytics01Icon,
  Cursor01Icon,
  EyeIcon,
  Megaphone01Icon,
  MoneyBag01Icon,
  Target01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import {
  CrmDashboardHeader,
  CrmMetricChart,
  CrmPills,
  CrmWeekdayChart,
} from '@/app/_components/crm/section/crm-dashboard-parts'
import { CrmMetricCard } from '@/app/_components/crm/section/crm-metric-card'
import {
  formatAxisLabel,
  getFortnightKey,
  toAreaRows,
} from '@/app/_components/crm/social/chart-utils'
import { SteelIcon } from '@/components/icon/icon'
import { Button, buttonVariants } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  useCrmGoogleAdsInsights,
  useCrmGoogleAdsOverview,
} from '@/src/hooks/use-crm-social-google-ads'
import type { CrmSocialGoogleAdsInsightsRange } from '@/src/schemas/crm-social-google-ads.schema'

const nf = new Intl.NumberFormat('pt-BR')
const nfCurrency = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const RANGES: { value: CrmSocialGoogleAdsInsightsRange; label: string }[] = [
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
  { value: '90d', label: '90 dias' },
]

const RECONNECT_CODES = new Set([
  'CRM_SOCIAL_CONNECTION_NOT_FOUND',
  'CRM_SOCIAL_SCOPE_MISSING',
  'CRM_SOCIAL_TOKEN_EXPIRED',
  'CRM_SOCIAL_NOT_CONFIGURED',
])

function ReconnectNotice({
  workspaceId,
  message,
}: {
  workspaceId: string
  message: string
}) {
  return (
    <div className='mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center'>
      <div className='flex size-14 items-center justify-center rounded-2xl border border-border/70 bg-card/70 text-muted-foreground'>
        <SteelIcon icon={Megaphone01Icon} size={24} className='text-blue-500' />
      </div>
      <div className='space-y-1.5'>
        <h2 className='font-heading font-semibold text-xl tracking-tight'>
          Conecte o Google Ads
        </h2>
        <p className='text-muted-foreground text-sm'>{message}</p>
      </div>
      <a
        href={`/api/workspaces/${workspaceId}/crm/social/google_ads/connect`}
        className={buttonVariants()}
      >
        Conectar Google Ads
      </a>
    </div>
  )
}

export function CrmGoogleAdsStudio({ workspaceId }: { workspaceId: string }) {
  const [range, setRange] = useState<CrmSocialGoogleAdsInsightsRange>('30d')

  const overviewQuery = useCrmGoogleAdsOverview(workspaceId)
  const insightsQuery = useCrmGoogleAdsInsights(workspaceId, range)

  const overview = overviewQuery.data
  const insights = insightsQuery.data
  const overviewErrorCode = (overviewQuery.error as { code?: string } | null)
    ?.code

  if (overviewQuery.isLoading && !overview) {
    return (
      <div className='mx-auto w-full max-w-6xl space-y-6 p-6'>
        <Skeleton className='h-20 w-full' />
        <div className='grid grid-cols-2 gap-3 md:grid-cols-4'>
          {['impressions', 'clicks', 'ctr', 'cost'].map((key) => (
            <Skeleton key={key} className='h-24 w-full' />
          ))}
        </div>
        <Skeleton className='h-72 w-full' />
      </div>
    )
  }

  if (!overview && overviewQuery.error) {
    return (
      <div className='p-6'>
        {RECONNECT_CODES.has(overviewErrorCode ?? '') ? (
          <ReconnectNotice
            workspaceId={workspaceId}
            message={overviewQuery.error.message}
          />
        ) : (
          <div className='text-center text-muted-foreground text-sm'>
            {overviewQuery.error.message}
            <div className='mt-3'>
              <Button
                variant='outline'
                size='sm'
                onClick={() => overviewQuery.refetch()}
              >
                Tentar novamente
              </Button>
            </div>
          </div>
        )}
      </div>
    )
  }

  if (!overview) return null

  const fields = {
    impressions: (p: { impressions: number }) => p.impressions,
    clicks: (p: { clicks: number }) => p.clicks,
    conversions: (p: { conversions: number }) => p.conversions,
    cost: (p: { costMicros: number }) => p.costMicros / 1_000_000,
  }
  const daily = insights ? toAreaRows(insights.series, fields, null) : []
  const chartRows =
    insights && range === '90d'
      ? toAreaRows(insights.series, fields, getFortnightKey)
      : daily
  const totals = insights?.totals ?? overview.totals
  const ctr =
    totals.impressions > 0 ? (totals.clicks / totals.impressions) * 100 : 0
  const cost = totals.costMicros / 1_000_000
  const cpc = totals.clicks > 0 ? cost / totals.clicks : 0
  const cpa = totals.conversions > 0 ? cost / totals.conversions : 0
  const money = (value: number) => `R$ ${nfCurrency.format(value)}`

  return (
    <div className='mx-auto w-full max-w-6xl space-y-6 p-6'>
      <CrmDashboardHeader
        icon={Megaphone01Icon}
        title='Google Ads'
        subtitle={overview.customerName}
        tone='bg-blue-500/10 text-blue-600 dark:text-blue-400'
      >
        <span className='shrink-0 rounded-full bg-emerald-500/10 px-2.5 py-0.5 font-medium text-emerald-700 text-xs dark:text-emerald-400'>
          {nf.format(overview.activeCampaigns)}{' '}
          {overview.activeCampaigns === 1
            ? 'campanha ativa'
            : 'campanhas ativas'}
        </span>
        <CrmPills
          label='Período'
          value={range}
          options={RANGES}
          onChange={setRange}
        />
      </CrmDashboardHeader>

      <div className='grid grid-cols-2 gap-3 lg:grid-cols-3'>
        <CrmMetricCard
          icon={MoneyBag01Icon}
          label='Investimento'
          value={money(cost)}
          hint={`CPC médio ${money(cpc)}`}
        />
        <CrmMetricCard
          icon={EyeIcon}
          label='Impressões'
          value={totals.impressions}
        />
        <CrmMetricCard
          icon={Cursor01Icon}
          label='Cliques'
          value={totals.clicks}
          hint={`CTR ${ctr.toFixed(2)}%`}
        />
        <CrmMetricCard
          icon={Target01Icon}
          label='Conversões'
          value={Math.round(totals.conversions)}
          hint={cpa > 0 ? `${money(cpa)} por conversão` : undefined}
        />
        <CrmMetricCard
          icon={Analytics01Icon}
          label='CTR'
          value={`${ctr.toFixed(2)}%`}
        />
        <CrmMetricCard
          icon={Megaphone01Icon}
          label='Campanhas ativas'
          value={overview.activeCampaigns}
        />
      </div>

      {insights ? (
        <>
          <CrmMetricChart
            title='Desempenho dos anúncios'
            data={chartRows}
            formatX={(value) => formatAxisLabel(value)}
            metrics={[
              { key: 'cost', label: 'Investimento' },
              { key: 'impressions', label: 'Impressões' },
              { key: 'clicks', label: 'Cliques' },
              { key: 'conversions', label: 'Conversões' },
            ]}
          />
          <CrmWeekdayChart
            title='Cliques por dia da semana (média)'
            data={daily}
            field='clicks'
            valueLabel='Cliques'
          />
        </>
      ) : (
        <Skeleton className='h-96 w-full rounded-xl' />
      )}
    </div>
  )
}
