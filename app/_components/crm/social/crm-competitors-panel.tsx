'use client'

import {
  ArrowDown01Icon,
  BinocularsIcon,
  Delete02Icon,
  RefreshIcon,
  Search01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { CrmCompetitorMetricsPanel } from '@/app/_components/crm/crm-competitor-metrics-panel'
import { CrmCompetitorQuickAdd } from '@/app/_components/crm/crm-competitor-quick-add'
import {
  PanelEmpty,
  PanelError,
} from '@/app/_components/crm/social/crm-panel-parts'
import { CRM_SOCIAL_PLATFORM_META } from '@/app/_components/crm/social/social-platform-meta'
import { SteelIcon } from '@/components/icon/icon'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm-action'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { apiFetch } from '@/src/hooks/_fetch'
import {
  deleteCrmResource,
  useCrmResourceList,
} from '@/src/hooks/use-crm-resource-list'
import type { CrmCompetitorDTO } from '@/types/crm-competitor'

type SyncResult = { processed: number; synced: number; failed: number }

const compactFmt = new Intl.NumberFormat('pt-BR', {
  notation: 'compact',
  maximumFractionDigits: 1,
})
const dateFmt = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
})

function initials(competitor: CrmCompetitorDTO) {
  return (competitor.displayName ?? competitor.handle)
    .replace('@', '')
    .slice(0, 2)
    .toUpperCase()
}

function CompetitorCard({
  competitor,
  workspaceId,
  slug,
  expanded,
  onToggle,
  onDelete,
}: {
  competitor: CrmCompetitorDTO
  workspaceId: string
  slug: string
  expanded: boolean
  onToggle: () => void
  onDelete: () => void
}) {
  const meta = CRM_SOCIAL_PLATFORM_META.find(
    (m) => m.platform === competitor.platform,
  )
  return (
    <li className='overflow-hidden rounded-xl border border-border/70 bg-background transition-colors hover:border-border'>
      <div className='flex items-center gap-2.5 p-2.5'>
        <button
          type='button'
          onClick={onToggle}
          aria-expanded={expanded}
          className='flex min-w-0 flex-1 items-center gap-2.5 text-left outline-none'
        >
          <span className='relative shrink-0'>
            <Avatar className='size-9'>
              <AvatarImage src={competitor.avatarUrl ?? undefined} />
              <AvatarFallback className='text-[11px]'>
                {initials(competitor)}
              </AvatarFallback>
            </Avatar>
            {meta ? (
              <span
                className={cn(
                  'absolute -right-0.5 -bottom-0.5 flex size-4 items-center justify-center rounded-full ring-2 ring-background',
                  meta.color,
                )}
              >
                <SteelIcon
                  icon={meta.icon}
                  size={9}
                  strokeWidth={2.5}
                  className='text-white'
                />
              </span>
            ) : null}
          </span>
          <span className='min-w-0 flex-1'>
            <span className='block truncate font-medium text-[13px] leading-tight'>
              {competitor.displayName ?? competitor.handle}
            </span>
            <span className='block truncate text-[11px] text-muted-foreground'>
              {competitor.handle}
              {competitor.lastSyncedAt
                ? ` · sync ${dateFmt.format(new Date(competitor.lastSyncedAt))}`
                : ''}
            </span>
          </span>
          <span className='shrink-0 text-right'>
            <span className='block font-semibold text-[13px] tabular-nums leading-tight'>
              {competitor.followersCount === null
                ? '—'
                : compactFmt.format(competitor.followersCount)}
            </span>
            <span className='block text-[10px] text-muted-foreground'>
              seguidores
            </span>
          </span>
          <SteelIcon
            icon={ArrowDown01Icon}
            size={14}
            className={cn(
              'shrink-0 text-muted-foreground transition-transform',
              expanded && 'rotate-180',
            )}
          />
        </button>
      </div>
      {expanded ? (
        <div className='space-y-3 border-border/60 border-t bg-muted/20 p-3'>
          <CrmCompetitorMetricsPanel
            workspaceId={workspaceId}
            competitorId={competitor.id}
            slug={slug}
          />
          <div className='flex justify-end'>
            <ConfirmAction
              trigger={
                <Button
                  variant='ghost'
                  size='icon-xs'
                  aria-label='Remover concorrente'
                  className='text-muted-foreground hover:text-destructive'
                >
                  <SteelIcon icon={Delete02Icon} strokeWidth={2} />
                </Button>
              }
              title='Remover este concorrente?'
              description='Ele sai da sua lista de acompanhamento.'
              onConfirm={onDelete}
            />
          </div>
        </div>
      ) : null}
    </li>
  )
}

export function CrmCompetitorsPanel({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const { items, isLoading, error, refetch } =
    useCrmResourceList<CrmCompetitorDTO>(workspaceId, 'competitors')
  const [query, setQuery] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [isSyncing, setIsSyncing] = useState(false)

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return items
    return items.filter((c) =>
      `${c.displayName ?? ''} ${c.handle}`.toLowerCase().includes(term),
    )
  }, [items, query])

  async function handleSyncNow() {
    setIsSyncing(true)
    try {
      const result = await apiFetch<SyncResult>(
        `/api/workspaces/${workspaceId}/crm/competitors/sync`,
        { method: 'POST' },
        'Não foi possível sincronizar agora.',
      )
      if (result.processed === 0) {
        toast.info('Nenhum concorrente do Instagram/YouTube para sincronizar.')
      } else {
        toast.success(
          `Sincronizado: ${result.synced} de ${result.processed} concorrente(s)${result.failed > 0 ? ` (${result.failed} falharam)` : ''}.`,
        )
      }
      refetch()
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Não foi possível sincronizar agora.',
      )
    } finally {
      setIsSyncing(false)
    }
  }

  async function handleDelete(id: string) {
    const result = await deleteCrmResource(workspaceId, 'competitors', id)
    if (!result.ok) {
      toast.error(result.message ?? 'Não foi possível remover.')
      return
    }
    toast.success('Concorrente removido')
    refetch()
  }

  return (
    <div className='flex flex-col gap-3'>
      <div className='flex items-center justify-between gap-2'>
        <div>
          <h3 className='font-semibold text-sm leading-tight'>Concorrentes</h3>
          <p className='text-[11px] text-muted-foreground'>
            {items.length === 0
              ? 'Acompanhe perfis rivais'
              : `${items.length} perfil(is) acompanhado(s)`}
          </p>
        </div>
        <div className='flex items-center gap-1'>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label='Sincronizar agora'
            title='Sincronizar agora'
            disabled={isSyncing}
            onClick={handleSyncNow}
          >
            <SteelIcon
              icon={RefreshIcon}
              strokeWidth={2}
              className={cn(isSyncing && 'animate-spin')}
            />
          </Button>
          <CrmCompetitorQuickAdd
            workspaceId={workspaceId}
            onAdded={refetch}
            compact
          />
        </div>
      </div>

      {items.length > 4 ? (
        <div className='relative'>
          <SteelIcon
            icon={Search01Icon}
            size={14}
            className='-translate-y-1/2 pointer-events-none absolute top-1/2 left-2.5 text-muted-foreground'
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='Buscar concorrentes…'
            className='h-8 pl-8 text-xs'
          />
        </div>
      ) : null}

      {error ? <PanelError message={error} /> : null}

      {isLoading && items.length === 0 ? (
        <div className='space-y-2'>
          <Skeleton className='h-14 w-full rounded-xl' />
          <Skeleton className='h-14 w-full rounded-xl' />
          <Skeleton className='h-14 w-full rounded-xl' />
        </div>
      ) : items.length === 0 && !error ? (
        <PanelEmpty
          icon={BinocularsIcon}
          title='Nenhum concorrente ainda'
          description='Busque um perfil do Instagram ou YouTube para comparar seguidores e ritmo de posts com a sua conta.'
        />
      ) : filtered.length === 0 && items.length > 0 ? (
        <p className='py-6 text-center text-muted-foreground text-xs'>
          Nenhum resultado para “{query}”.
        </p>
      ) : (
        <ul className='space-y-2'>
          {filtered.map((competitor) => (
            <CompetitorCard
              key={competitor.id}
              competitor={competitor}
              workspaceId={workspaceId}
              slug={slug}
              expanded={expandedId === competitor.id}
              onToggle={() =>
                setExpandedId((id) =>
                  id === competitor.id ? null : competitor.id,
                )
              }
              onDelete={() => handleDelete(competitor.id)}
            />
          ))}
        </ul>
      )}
    </div>
  )
}
