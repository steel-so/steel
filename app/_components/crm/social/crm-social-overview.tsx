'use client'

import {
  Calendar01Icon,
  Facebook01Icon,
  InstagramIcon,
  PlayIcon,
  Share08Icon,
  TiktokIcon,
  UserMultipleIcon,
  YoutubeIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { CrmBarChart } from '@/app/_components/crm/section/crm-bar-chart'
import {
  CrmMetricCard,
  formatMetric,
} from '@/app/_components/crm/section/crm-metric-card'
import { SteelIcon } from '@/components/icon/icon'
import { Skeleton } from '@/components/ui/skeleton'
import {
  useCrmConnectedPlatforms,
  useCrmScheduledPosts,
} from '@/src/hooks/use-crm-social'
import { useCrmFacebookOverview } from '@/src/hooks/use-crm-social-facebook'
import { useCrmInstagramOverview } from '@/src/hooks/use-crm-social-instagram'
import { useCrmTiktokOverview } from '@/src/hooks/use-crm-social-tiktok'
import { useCrmYoutubeOverview } from '@/src/hooks/use-crm-social-youtube'

type Network = {
  key: string
  label: string
  href: string
  icon: typeof InstagramIcon
  color: string
  loading: boolean
  account?: string
  followers?: number
  posts?: number
}

const dateFormat = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

/** Mini dashboard with the numbers of every connected network together. */
export function CrmSocialOverview({
  workspaceId,
  base,
}: {
  workspaceId: string
  base: string
}) {
  const { platforms, isLoading: connectionsLoading } =
    useCrmConnectedPlatforms(workspaceId)
  const instagram = useCrmInstagramOverview(workspaceId, undefined, {
    enabled: platforms.has('INSTAGRAM'),
  })
  const facebook = useCrmFacebookOverview(workspaceId, undefined, {
    enabled: platforms.has('FACEBOOK'),
  })
  const youtube = useCrmYoutubeOverview(workspaceId, {
    enabled: platforms.has('YOUTUBE'),
  })
  const tiktok = useCrmTiktokOverview(workspaceId, {
    enabled: platforms.has('TIKTOK'),
  })
  const scheduled = useCrmScheduledPosts(workspaceId)

  const networks: Network[] = [
    {
      key: 'instagram',
      label: 'Instagram',
      href: `${base}/instagram`,
      icon: InstagramIcon,
      color: '#E4405F',
      loading: instagram.isLoading || connectionsLoading,
      account: instagram.data ? `@${instagram.data.username}` : undefined,
      followers: instagram.data?.followersCount,
      posts: instagram.data?.mediaCount,
    },
    {
      key: 'facebook',
      label: 'Facebook',
      href: `${base}/facebook`,
      icon: Facebook01Icon,
      color: '#1877F2',
      loading: facebook.isLoading || connectionsLoading,
      account: facebook.data?.name,
      followers: facebook.data?.followersCount,
    },
    {
      key: 'youtube',
      label: 'YouTube',
      href: `${base}/youtube`,
      icon: YoutubeIcon,
      color: '#FF0000',
      loading: youtube.isLoading || connectionsLoading,
      account: youtube.data?.title,
      followers: youtube.data?.subscriberCount,
      posts: youtube.data?.videoCount,
    },
    {
      key: 'tiktok',
      label: 'TikTok',
      href: `${base}/tiktok`,
      icon: TiktokIcon,
      color: '#FE2C55',
      loading: tiktok.isLoading || connectionsLoading,
      account: tiktok.data?.displayName,
      followers: tiktok.data?.followerCount,
      posts: tiktok.data?.videoCount,
    },
  ]

  const connected = networks.filter(
    (network) => network.followers !== undefined,
  )
  const totalFollowers = connected.reduce(
    (sum, network) => sum + (network.followers ?? 0),
    0,
  )
  const totalPosts = connected.reduce(
    (sum, network) => sum + (network.posts ?? 0),
    0,
  )
  const upcoming = (scheduled.data ?? [])
    .filter((post) => post.status === 'SCHEDULED' && post.scheduledFor)
    .sort(
      (a, b) =>
        new Date(a.scheduledFor as string).getTime() -
        new Date(b.scheduledFor as string).getTime(),
    )

  return (
    <div className='mx-auto w-full max-w-5xl space-y-6 p-6'>
      <div className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
        <CrmMetricCard
          icon={UserMultipleIcon}
          label='Seguidores somados'
          value={totalFollowers}
        />
        <CrmMetricCard icon={PlayIcon} label='Publicações' value={totalPosts} />
        <CrmMetricCard
          icon={Calendar01Icon}
          label='Posts agendados'
          value={upcoming.length}
          hint={
            upcoming[0]?.scheduledFor
              ? `Próximo: ${dateFormat.format(new Date(upcoming[0].scheduledFor))}`
              : 'Nada na fila'
          }
        />
        <CrmMetricCard
          icon={Share08Icon}
          label='Redes conectadas'
          value={`${connected.length} de ${networks.length}`}
        />
      </div>

      <section className='space-y-3 rounded-xl border border-border/70 bg-card p-4'>
        <h3 className='font-heading font-semibold text-sm tracking-tight'>
          Audiência por rede
        </h3>
        {connected.length > 0 ? (
          <CrmBarChart
            valueLabel='Seguidores'
            data={connected.map((network) => ({
              key: network.key,
              label: network.label,
              value: network.followers ?? 0,
              color: network.color,
            }))}
          />
        ) : (
          <p className='py-12 text-center text-muted-foreground text-sm'>
            Conecte uma rede para ver a audiência aqui.
          </p>
        )}
      </section>

      <section className='grid gap-3 sm:grid-cols-2'>
        {networks.map((network) => (
          <Link
            key={network.key}
            href={network.href}
            className='group flex items-center gap-3 rounded-xl border border-border/70 bg-card p-4 transition-colors hover:bg-muted/40'
          >
            <span
              className='flex size-10 shrink-0 items-center justify-center rounded-xl text-white'
              style={{ backgroundColor: network.color }}
            >
              <SteelIcon icon={network.icon} size={18} strokeWidth={2} />
            </span>
            <div className='min-w-0 flex-1'>
              <p className='font-medium text-sm'>{network.label}</p>
              {network.loading ? (
                <Skeleton className='mt-1 h-3 w-24' />
              ) : network.followers !== undefined ? (
                <p className='truncate text-muted-foreground text-xs'>
                  {network.account} · {formatMetric(network.followers)}{' '}
                  seguidores
                </p>
              ) : (
                <p className='text-muted-foreground text-xs'>
                  Não conectado. Clique para conectar.
                </p>
              )}
            </div>
          </Link>
        ))}
      </section>
    </div>
  )
}
