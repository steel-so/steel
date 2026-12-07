'use client'

import {
  EyeIcon,
  GoogleIcon,
  Pulse01Icon,
  UserMultipleIcon,
  WebDesign01Icon,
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
  useCrmGoogleAnalyticsInsights,
  useCrmGoogleAnalyticsOverview,
} from '@/src/hooks/use-crm-social-google-analytics'
import type { CrmSocialGoogleAnalyticsInsightsRange } from '@/src/schemas/crm-social-google-analytics.schema'

const RANGES: {
  value: CrmSocialGoogleAnalyticsInsightsRange
  label: string
}[] = [
  { value: '7d', label: '7 dias' },
  { value: '28d', label: '28 dias' },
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
        <SteelIcon icon={GoogleIcon} size={24} />
      </div>
      <div className='space-y-1.5'>
        <h2 className='font-heading font-semibold text-xl tracking-tight'>
          Conecte o Google Analytics
        </h2>
        <p className='text-muted-foreground text-sm'>{message}</p>
      </div>
      <a
        href={`/api/workspaces/${workspaceId}/crm/social/google_analytics/connect`}
        className={buttonVariants()}
      >
        Conectar Google Analytics
      </a>
    </div>
  )
}

export function CrmGoogleAnalyticsStudio({
  workspaceId,
}: {
  workspaceId: string
}) {
  const [range, setRange] =
    useState<CrmSocialGoogleAnalyticsInsightsRange>('28d')

  const overviewQuery = useCrmGoogleAnalyticsOverview(workspaceId)
  const insightsQuery = useCrmGoogleAnalyticsInsights(workspaceId, range)

  const overview = overviewQuery.data
  const insights = insightsQuery.data

  const overviewErrorCode = (overviewQuery.error as { code?: string } | null)
    ?.code
  const insightsErrorCode = (insightsQuery.error as { code?: string } | null)
    ?.code

  if (overviewQuery.isLoading && !overview) {
    return (
      <div className='mx-auto w-full max-w-6xl space-y-6 p-6'>
        <Skeleton className='h-20 w-full' />
        <div className='grid grid-cols-2 gap-3 sm:grid-cols-4'>
          <Skeleton className='h-20' />
          <Skeleton className='h-20' />
          <Skeleton className='h-20' />
          <Skeleton className='h-20' />
        </div>
        <Skeleton className='h-72 w-full' />
      </div>
    )
  }

  if (
    !overview &&
    overviewQuery.error &&
    RECONNECT_CODES.has(overviewErrorCode ?? '')
  ) {
    return (
      <div className='p-6'>
        <ReconnectNotice
          workspaceId={workspaceId}
          message={overviewQuery.error.message}
        />
      </div>
    )
  }

  if (!overview) {
    return (
      <div className='p-6 text-center text-muted-foreground text-sm'>
        {overviewQuery.error?.message ??
          'Não foi possível carregar a propriedade.'}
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
    )
  }

  const insightsNeedsReconnect =
    !insights &&
    insightsQuery.error &&
    RECONNECT_CODES.has(insightsErrorCode ?? '')

  const fields = {
    activeUsers: (p: { activeUsers: number }) => p.activeUsers,
    sessions: (p: { sessions: number }) => p.sessions,
    screenPageViews: (p: { screenPageViews: number }) => p.screenPageViews,
  }
  const daily = insights ? toAreaRows(insights.series, fields, null) : []
  const chartRows =
    insights && range === '90d'
      ? toAreaRows(insights.series, fields, getFortnightKey)
      : daily
  const totals = insights?.totals ?? overview.totals
  const pagesPerSession =
    totals.sessions > 0 ? totals.screenPageViews / totals.sessions : 0
  const sessionsPerUser =
    totals.activeUsers > 0 ? totals.sessions / totals.activeUsers : 0

  return (
    <div className='mx-auto w-full max-w-6xl space-y-6 p-6'>
      <CrmDashboardHeader
        icon={GoogleIcon}
        title={overview.propertyName}
        subtitle={overview.accountName}
        tone='bg-orange-500/10 text-orange-600 dark:text-orange-400'
      >
        <CrmPills
          label='Período'
          value={range}
          options={RANGES}
          onChange={setRange}
        />
      </CrmDashboardHeader>

      {insightsNeedsReconnect ? (
        <p className='rounded-xl border border-border/70 bg-card px-4 py-6 text-center text-muted-foreground text-sm'>
          {insightsQuery.error?.message}
        </p>
      ) : (
        <>
          <div className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
            <CrmMetricCard
              icon={UserMultipleIcon}
              label='Usuários ativos'
              value={totals.activeUsers}
            />
            <CrmMetricCard
              icon={Pulse01Icon}
              label='Sessões'
              value={totals.sessions}
              hint={`${sessionsPerUser.toFixed(2)} por usuário`}
            />
            <CrmMetricCard
              icon={WebDesign01Icon}
              label='Páginas vistas'
              value={totals.screenPageViews}
              hint={`${pagesPerSession.toFixed(2)} por sessão`}
            />
            <CrmMetricCard
              icon={EyeIcon}
              label='Eventos'
              value={totals.eventCount}
            />
          </div>

          {insights ? (
            <>
              <CrmMetricChart
                title='Tráfego do site'
                data={chartRows}
                formatX={(value) => formatAxisLabel(value)}
                metrics={[
                  { key: 'activeUsers', label: 'Usuários' },
                  { key: 'sessions', label: 'Sessões' },
                  { key: 'screenPageViews', label: 'Páginas vistas' },
                ]}
              />
              <CrmWeekdayChart
                title='Sessões por dia da semana (média)'
                data={daily}
                field='sessions'
                valueLabel='Sessões'
              />
            </>
          ) : (
            <Skeleton className='h-96 w-full rounded-xl' />
          )}
        </>
      )}
    </div>
  )
}
