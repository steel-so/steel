'use client'

import {
  Analytics01Icon,
  Bookmark01Icon,
  Comment01Icon,
  EyeIcon,
  FavouriteIcon,
  InstagramIcon,
  UserMultipleIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useMemo, useState } from 'react'
import { CrmAreaChart } from '@/app/_components/crm/section/crm-area-chart'
import {
  CrmMetricCard,
  formatMetric,
} from '@/app/_components/crm/section/crm-metric-card'
import { SteelIcon } from '@/components/icon/icon'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import {
  isCrmSocialReconnectError,
  useCrmInstagramEngagement,
  useCrmInstagramInsights,
} from '@/src/hooks/use-crm-social-instagram'
import type {
  CrmInstagramInsightsRange,
  CrmInstagramMediaEngagement,
} from '@/src/schemas/crm-social-instagram.schema'
import { formatAxisLabel, getFortnightKey } from '../chart-utils'

const RANGES: { value: CrmInstagramInsightsRange; label: string }[] = [
  { value: '7d', label: '7 dias' },
  { value: '28d', label: '28 dias' },
  { value: '90d', label: '90 dias' },
]

type Point = {
  date: string
  impressions: number
  reach: number
  profileViews: number
}

/** 90-day series is summed per fortnight so the chart stays legible. */
function bucketSeries(series: Point[], fortnights: boolean) {
  if (!fortnights) return series
  const buckets = new Map<string, Point>()
  for (const point of series) {
    const key = getFortnightKey(point.date)
    const bucket = buckets.get(key) ?? {
      date: key,
      impressions: 0,
      reach: 0,
      profileViews: 0,
    }
    bucket.impressions += point.impressions
    bucket.reach += point.reach
    bucket.profileViews += point.profileViews
    buckets.set(key, bucket)
  }
  return [...buckets.values()]
}

function TopPost({
  item,
  rank,
}: {
  item: CrmInstagramMediaEngagement
  rank: number
}) {
  const image = item.mediaType === 'VIDEO' ? item.thumbnailUrl : item.mediaUrl
  const row = (
    <div className='flex items-center gap-3 rounded-xl border border-border/70 bg-card p-2 transition-colors hover:bg-muted/50'>
      <span className='w-4 text-center font-heading font-semibold text-muted-foreground text-xs'>
        {rank}
      </span>
      <div className='size-12 shrink-0 overflow-hidden rounded-lg bg-muted'>
        {image ? (
          <img src={image} alt='' className='size-full object-cover' />
        ) : (
          <div className='flex size-full items-center justify-center text-muted-foreground/40'>
            <SteelIcon icon={InstagramIcon} size={18} />
          </div>
        )}
      </div>
      <div className='min-w-0 flex-1 space-y-1'>
        <p className='truncate text-sm'>{item.caption || 'Sem legenda'}</p>
        <div className='flex gap-3 text-muted-foreground text-xs tabular-nums'>
          <span className='flex items-center gap-1'>
            <SteelIcon icon={FavouriteIcon} size={12} />
            {formatMetric(item.likeCount)}
          </span>
          <span className='flex items-center gap-1'>
            <SteelIcon icon={Comment01Icon} size={12} />
            {formatMetric(item.commentsCount)}
          </span>
          <span className='flex items-center gap-1'>
            <SteelIcon icon={Bookmark01Icon} size={12} />
            {formatMetric(item.saved)}
          </span>
        </div>
      </div>
    </div>
  )
  if (!item.permalink) return row
  return (
    <a href={item.permalink} target='_blank' rel='noreferrer' className='block'>
      {row}
    </a>
  )
}

export function InstagramAnalyticsPanel({
  workspaceId,
  connectionId,
}: {
  workspaceId: string
  connectionId?: string
}) {
  const [range, setRange] = useState<CrmInstagramInsightsRange>('28d')
  const insightsQuery = useCrmInstagramInsights(
    workspaceId,
    range,
    connectionId,
  )
  const engagementQuery = useCrmInstagramEngagement(workspaceId, connectionId)
  const insights = insightsQuery.data
  const engagement = engagementQuery.data

  const chartData = useMemo(
    () => (insights ? bucketSeries(insights.series, range === '90d') : []),
    [insights, range],
  )

  return (
    <div className='space-y-6'>
      <section className='space-y-3'>
        <div className='flex items-center justify-between gap-3'>
          <h3 className='font-heading font-semibold text-sm tracking-tight'>
            Desempenho
          </h3>
          <div className='flex gap-0.5 rounded-lg bg-muted p-0.5'>
            {RANGES.map((item) => (
              <button
                key={item.value}
                type='button'
                aria-pressed={range === item.value}
                onClick={() => setRange(item.value)}
                className={cn(
                  'h-7 rounded-md px-2.5 font-medium text-xs transition-all',
                  range === item.value
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {isCrmSocialReconnectError(insightsQuery.error) ? (
          <p className='rounded-xl border border-border/70 bg-card px-4 py-6 text-center text-muted-foreground text-sm'>
            {insightsQuery.error instanceof Error
              ? insightsQuery.error.message
              : 'Reconecte a conta.'}
          </p>
        ) : insights ? (
          <>
            <div className='grid grid-cols-1 gap-3 @lg:grid-cols-3'>
              <CrmMetricCard
                icon={Analytics01Icon}
                label='Visualizações'
                value={insights.totals.impressions}
              />
              <CrmMetricCard
                icon={EyeIcon}
                label='Alcance'
                value={insights.totals.reach}
              />
              <CrmMetricCard
                icon={UserMultipleIcon}
                label='Visitas ao perfil'
                value={insights.totals.profileViews}
              />
            </div>
            <div className='rounded-xl border border-border/70 bg-card p-3'>
              {chartData.length > 0 ? (
                <CrmAreaChart
                  data={chartData}
                  xKey='date'
                  formatX={formatAxisLabel}
                  series={[
                    { key: 'impressions', label: 'Visualizações' },
                    { key: 'reach', label: 'Alcance' },
                    { key: 'profileViews', label: 'Visitas' },
                  ]}
                />
              ) : (
                <p className='py-16 text-center text-muted-foreground text-sm'>
                  Sem dados no período.
                </p>
              )}
            </div>
          </>
        ) : (
          <Skeleton className='h-64 w-full rounded-xl' />
        )}
      </section>

      <section className='space-y-3'>
        <h3 className='font-heading font-semibold text-sm tracking-tight'>
          Engajamento dos últimos 7 dias
        </h3>
        {engagement ? (
          <>
            <div className='grid grid-cols-1 gap-3 @lg:grid-cols-3'>
              <CrmMetricCard
                icon={EyeIcon}
                label='Views'
                value={engagement.views7d}
              />
              <CrmMetricCard
                icon={Bookmark01Icon}
                label='Salvamentos'
                value={engagement.saves7d}
              />
              <CrmMetricCard
                icon={UserMultipleIcon}
                label='Visitas ao perfil'
                value={engagement.profileViews7d}
              />
            </div>
            {engagement.top5.length > 0 ? (
              <div className='space-y-2'>
                <p className='text-muted-foreground text-xs'>
                  Posts mais quentes
                </p>
                {engagement.top5.map((item, index) => (
                  <TopPost key={item.id} item={item} rank={index + 1} />
                ))}
              </div>
            ) : (
              <p className='rounded-xl border border-border/70 bg-card px-4 py-6 text-center text-muted-foreground text-sm'>
                Nenhuma publicação nos últimos 7 dias.
              </p>
            )}
          </>
        ) : (
          <Skeleton className='h-40 w-full rounded-xl' />
        )}
      </section>
    </div>
  )
}
