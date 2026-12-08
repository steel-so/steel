'use client'

import {
  CursorPointer01Icon,
  Mail01Icon,
  Megaphone01Icon,
  NewsIcon,
  UserGroup02Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { CrmBarChart } from '@/app/_components/crm/section/crm-bar-chart'
import { CrmDashboardCard } from '@/app/_components/crm/section/crm-dashboard-parts'
import { CrmMetricCard } from '@/app/_components/crm/section/crm-metric-card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { useCrmCampaigns } from '@/src/hooks/use-crm-campaigns'
import { useCrmEmailClickRate } from '@/src/hooks/use-crm-email-click-rate'
import { useCrmNewsletters } from '@/src/hooks/use-crm-newsletters'
import { useCrmResourceList } from '@/src/hooks/use-crm-resource-list'
import type { CrmCampaignStatusDTO } from '@/types/crm-campaign'
import type { CrmMailingListDTO } from '@/types/crm-email-marketing'

const STATUS_LABELS: Record<CrmCampaignStatusDTO, string> = {
  DRAFT: 'Rascunho',
  SCHEDULED: 'Agendada',
  SENDING: 'Enviando',
  PAUSED: 'Pausada',
  COMPLETED: 'Concluída',
  CANCELED: 'Cancelada',
  FAILED: 'Falhou',
}

const STATUS_TONE: Record<CrmCampaignStatusDTO, string> = {
  DRAFT: 'bg-muted text-muted-foreground',
  SCHEDULED: 'bg-blue-500/10 text-blue-700 dark:text-blue-400',
  SENDING: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  PAUSED: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  COMPLETED: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  CANCELED: 'bg-muted text-muted-foreground',
  FAILED: 'bg-red-500/10 text-red-700 dark:text-red-400',
}

const percent = (part: number, whole: number) =>
  whole > 0 ? `${((part / whole) * 100).toFixed(1).replace('.', ',')}%` : '—'

const formatRate = (value: number | null | undefined) =>
  value == null ? '—' : `${value.toFixed(1).replace('.', ',')}%`

/** Mini dashboard for Campanhas: delivery funnel, status mix and top sends. */
export function CrmCampaignsOverview({
  workspaceId,
  base,
}: {
  workspaceId: string
  base: string
}) {
  const campaigns = useCrmCampaigns(workspaceId)
  const newsletters = useCrmNewsletters(workspaceId)
  const clickRate = useCrmEmailClickRate(workspaceId).data
  const lists = useCrmResourceList<CrmMailingListDTO>(
    workspaceId,
    'mailing-lists',
  )

  const items = (campaigns.data ?? []).filter((item) => !item.archivedAt)
  const totals = items.reduce(
    (sum, item) => ({
      sent: sum.sent + item.kpis.emailSent,
      delivered: sum.delivered + item.kpis.emailDelivered,
      opened: sum.opened + item.kpis.emailOpened,
      clicked: sum.clicked + item.kpis.emailClicked,
      conversions: sum.conversions + item.kpis.conversions,
    }),
    { sent: 0, delivered: 0, opened: 0, clicked: 0, conversions: 0 },
  )
  const subscribers = (newsletters.data ?? []).reduce(
    (sum, item) => sum + item.counts.active,
    0,
  )
  const listMembers = lists.items.reduce(
    (sum, item) => sum + item.memberCount,
    0,
  )
  const active = items.filter(
    (item) => item.status === 'SENDING' || item.status === 'SCHEDULED',
  ).length

  const funnel = [
    { key: 'sent', label: 'Enviados', value: totals.sent },
    { key: 'delivered', label: 'Entregues', value: totals.delivered },
    { key: 'opened', label: 'Abertos', value: totals.opened },
    { key: 'clicked', label: 'Cliques', value: totals.clicked },
    { key: 'conversions', label: 'Conversões', value: totals.conversions },
  ]
  const recent = [...items]
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    )
    .slice(0, 6)

  if (campaigns.isLoading) {
    return (
      <div className='mx-auto w-full max-w-6xl space-y-4 p-6'>
        <Skeleton className='h-28 w-full rounded-xl' />
        <Skeleton className='h-72 w-full rounded-xl' />
      </div>
    )
  }

  return (
    <div className='mx-auto w-full max-w-6xl space-y-6 p-6'>
      <div className='grid grid-cols-2 gap-3 lg:grid-cols-5'>
        <CrmMetricCard
          icon={Megaphone01Icon}
          label='Campanhas'
          value={items.length}
          hint={`${active} em andamento ou agendadas`}
        />
        <CrmMetricCard
          icon={Mail01Icon}
          label='Taxa de abertura'
          value={percent(totals.opened, totals.delivered)}
          hint={`${totals.delivered} entregues`}
        />
        <CrmMetricCard
          icon={CursorPointer01Icon}
          label='Taxa de clique'
          value={formatRate(clickRate?.total.ratePercent)}
          hint={`Campanhas ${formatRate(clickRate?.campaigns.ratePercent)} · Newsletters ${formatRate(clickRate?.newsletters.ratePercent)}`}
        />
        <CrmMetricCard
          icon={NewsIcon}
          label='Assinantes de newsletter'
          value={subscribers}
          hint={`${newsletters.data?.length ?? 0} newsletters`}
        />
        <CrmMetricCard
          icon={UserGroup02Icon}
          label='Contatos em listas'
          value={listMembers}
          hint={`${lists.items.length} listas`}
        />
      </div>

      <div className='grid gap-4 lg:grid-cols-5'>
        <CrmDashboardCard
          title='Funil de e-mail (todas as campanhas)'
          className='lg:col-span-3'
        >
          {totals.sent > 0 ? (
            <CrmBarChart data={funnel} valueLabel='Contatos' />
          ) : (
            <p className='py-20 text-center text-muted-foreground text-sm'>
              Nenhum e-mail enviado ainda.
            </p>
          )}
        </CrmDashboardCard>

        <CrmDashboardCard
          title='Campanhas por status'
          className='lg:col-span-2'
        >
          <ul className='space-y-2.5'>
            {(Object.keys(STATUS_LABELS) as CrmCampaignStatusDTO[]).map(
              (status) => {
                const count = items.filter(
                  (item) => item.status === status,
                ).length
                return (
                  <li
                    key={status}
                    className='flex items-center justify-between text-sm'
                  >
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-0.5 font-medium text-xs',
                        STATUS_TONE[status],
                      )}
                    >
                      {STATUS_LABELS[status]}
                    </span>
                    <span className='font-medium tabular-nums'>{count}</span>
                  </li>
                )
              },
            )}
          </ul>
        </CrmDashboardCard>
      </div>

      <CrmDashboardCard
        title='Campanhas recentes'
        action={
          <Link
            href={`${base}/campaigns`}
            className='text-muted-foreground text-xs hover:text-foreground'
          >
            Ver todas
          </Link>
        }
      >
        {recent.length === 0 ? (
          <p className='py-8 text-center text-muted-foreground text-sm'>
            Nenhuma campanha criada ainda.
          </p>
        ) : (
          <ul className='divide-y divide-border/60'>
            {recent.map((item) => (
              <li key={item.id}>
                <Link
                  href={`${base}/campaigns/${item.id}`}
                  className='flex items-center justify-between gap-4 py-3 transition-colors hover:text-primary'
                >
                  <div className='min-w-0'>
                    <p className='truncate font-medium text-sm'>{item.name}</p>
                    <p className='text-muted-foreground text-xs'>
                      {item.kpis.recipients} destinatários ·{' '}
                      {percent(item.kpis.emailOpened, item.kpis.emailDelivered)}{' '}
                      de abertura · {item.kpis.conversions} conversões
                    </p>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2.5 py-0.5 font-medium text-xs',
                      STATUS_TONE[item.status],
                    )}
                  >
                    {STATUS_LABELS[item.status]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CrmDashboardCard>
    </div>
  )
}
