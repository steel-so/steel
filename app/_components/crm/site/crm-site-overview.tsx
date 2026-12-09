'use client'

import {
  Calendar01Icon,
  FormIcon,
  MoneyBag01Icon,
  StarIcon,
  WebDesign01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { CrmAreaChart } from '@/app/_components/crm/section/crm-area-chart'
import { CrmBarChart } from '@/app/_components/crm/section/crm-bar-chart'
import { CrmDashboardCard } from '@/app/_components/crm/section/crm-dashboard-parts'
import { CrmMetricCard } from '@/app/_components/crm/section/crm-metric-card'
import {
  formatAxisLabel,
  toAreaRows,
} from '@/app/_components/crm/social/chart-utils'
import { SteelIcon } from '@/components/icon/icon'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { useCrmBanners } from '@/src/hooks/use-crm-banners'
import {
  useCrmGoogleConnection,
  useCrmGoogleReviewsSummary,
} from '@/src/hooks/use-crm-google-presence'
import { useCrmSites, useSiteForms } from '@/src/hooks/use-crm-sites'
import { useCrmConnectedPlatforms } from '@/src/hooks/use-crm-social'
import {
  useCrmGoogleAdsInsights,
  useCrmGoogleAdsOverview,
} from '@/src/hooks/use-crm-social-google-ads'
import { useCrmGoogleAnalyticsInsights } from '@/src/hooks/use-crm-social-google-analytics'

const money = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})
const dateFormat = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
})

/** Mini dashboard for the Site section: sites, traffic, ads and reputation. */
export function CrmSiteOverview({
  workspaceId,
  base,
}: {
  workspaceId: string
  base: string
}) {
  const sites = useCrmSites(workspaceId)
  const forms = useSiteForms(workspaceId)
  const banners = useCrmBanners(workspaceId)
  const { platforms } = useCrmConnectedPlatforms(workspaceId)
  const googleConnection = useCrmGoogleConnection(workspaceId)
  const reviews = useCrmGoogleReviewsSummary(
    workspaceId,
    googleConnection.data?.connected === true,
  )
  const hasAnalytics = platforms.has('GOOGLE_ANALYTICS')
  const hasAds = platforms.has('GOOGLE_ADS')
  const analytics = useCrmGoogleAnalyticsInsights(workspaceId, '28d', {
    enabled: hasAnalytics,
  })
  const adsOverview = useCrmGoogleAdsOverview(workspaceId, {
    enabled: hasAds,
  })
  const ads = useCrmGoogleAdsInsights(workspaceId, '30d', { enabled: hasAds })

  const siteList = sites.data ?? []
  const published = siteList.filter((site) => site.status === 'PUBLISHED')
  const pages = siteList.reduce((sum, site) => sum + site.pageCount, 0)
  const traffic = analytics.data
    ? toAreaRows(
        analytics.data.series,
        {
          activeUsers: (point) => point.activeUsers,
          sessions: (point) => point.sessions,
        },
        null,
      )
    : []
  const summary = reviews.data
  const distribution = summary
    ? (['5', '4', '3', '2', '1'] as const).map((star) => ({
        key: `s${star}`,
        label: `${star}★`,
        value: summary.distribution[star],
      }))
    : []
  const adCost = ads.data ? ads.data.totals.costMicros / 1_000_000 : null

  return (
    <div className='mx-auto w-full max-w-6xl space-y-6 p-6'>
      <div className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
        <CrmMetricCard
          icon={WebDesign01Icon}
          label='Sites publicados'
          value={`${published.length} de ${siteList.length}`}
          hint={`${pages} páginas no total`}
        />
        <CrmMetricCard
          icon={FormIcon}
          label='Formulários'
          value={forms.data?.length ?? 0}
          hint={`${banners.data?.length ?? 0} banners`}
        />
        <CrmMetricCard
          icon={StarIcon}
          label='Nota no Google'
          value={
            summary?.averageRating
              ? summary.averageRating.toFixed(1).replace('.', ',')
              : '—'
          }
          hint={
            summary
              ? `${summary.unrepliedCount} sem resposta`
              : 'Perfil não conectado'
          }
        />
        <CrmMetricCard
          icon={MoneyBag01Icon}
          label='Investimento em Ads (30d)'
          value={adCost === null ? '—' : money.format(adCost)}
          hint={
            adsOverview.data
              ? `${adsOverview.data.activeCampaigns} campanhas ativas`
              : 'Google Ads não conectado'
          }
        />
      </div>

      <div className='grid gap-4 lg:grid-cols-5'>
        <CrmDashboardCard
          title='Visitantes nos últimos 28 dias'
          className='lg:col-span-3'
          action={
            <Link
              href={`${base}/site/google-analytics`}
              className='text-muted-foreground text-xs hover:text-foreground'
            >
              Ver Analytics
            </Link>
          }
        >
          {traffic.length > 0 ? (
            <CrmAreaChart
              data={traffic}
              xKey='date'
              formatX={(value) => formatAxisLabel(value)}
              series={[
                { key: 'activeUsers', label: 'Usuários' },
                { key: 'sessions', label: 'Sessões' },
              ]}
            />
          ) : analytics.isLoading ? (
            <Skeleton className='h-64 w-full' />
          ) : (
            <p className='py-20 text-center text-muted-foreground text-sm'>
              Conecte o Google Analytics para ver o tráfego.{' '}
              <Link
                href={`${base}/site/google-analytics`}
                className='font-medium text-foreground underline underline-offset-2'
              >
                Conectar
              </Link>
            </p>
          )}
        </CrmDashboardCard>

        <CrmDashboardCard
          title='Avaliações por nota'
          className='lg:col-span-2'
          action={
            <Link
              href={`${base}/google/reviews`}
              className='text-muted-foreground text-xs hover:text-foreground'
            >
              Ver avaliações
            </Link>
          }
        >
          {distribution.length > 0 ? (
            <CrmBarChart data={distribution} valueLabel='Avaliações' />
          ) : (
            <p className='py-20 text-center text-muted-foreground text-sm'>
              Conecte o Perfil da empresa para ver as avaliações.
            </p>
          )}
        </CrmDashboardCard>
      </div>

      <CrmDashboardCard
        title='Sites'
        action={
          <Link
            href={`${base}/sites`}
            className='text-muted-foreground text-xs hover:text-foreground'
          >
            Gerenciar sites
          </Link>
        }
      >
        {siteList.length === 0 ? (
          <p className='py-8 text-center text-muted-foreground text-sm'>
            Nenhum site criado ainda.
          </p>
        ) : (
          <ul className='divide-y divide-border/60'>
            {siteList.slice(0, 6).map((site) => (
              <li key={site.id}>
                <Link
                  href={`${base}/sites/${site.id}`}
                  className='flex items-center justify-between gap-4 py-3 transition-colors hover:text-primary'
                >
                  <div className='min-w-0'>
                    <p className='truncate font-medium text-sm'>{site.name}</p>
                    <p className='truncate text-muted-foreground text-xs'>
                      {site.url}
                    </p>
                  </div>
                  <div className='flex shrink-0 items-center gap-3 text-muted-foreground text-xs'>
                    <span className='flex items-center gap-1'>
                      <SteelIcon icon={Calendar01Icon} size={12} />
                      {dateFormat.format(new Date(site.updatedAt))}
                    </span>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 font-medium',
                        site.status === 'PUBLISHED'
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                          : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {site.status === 'PUBLISHED' ? 'Publicado' : 'Rascunho'}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CrmDashboardCard>
    </div>
  )
}
