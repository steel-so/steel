'use client'

import { RefreshIcon } from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { useEffect, useRef } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import {
  useIntegrationStatuses,
  useIntegrationStatusMutations,
} from '@/src/hooks/use-integration-status'
import {
  INTEGRATION_REGISTRY,
  type IntegrationKind,
  type IntegrationStatus,
  type IntegrationView,
} from '@/src/lib/integrations/registry'
import { formatIntegrationDate } from './integration-kit'

/**
 * Unified status of every integration of the workspace: badge, reason, last
 * successful sync (and last attempt/error when different) and the
 * Reconectar / Sincronizar agora actions. The list comes from
 * `GET /integrations?view=status`; members see it, OWNER/ADMIN and the user
 * who connected an integration can act on it.
 */

const BADGE_TONE: Record<IntegrationStatus, string> = {
  CONNECTED:
    'border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  ATTENTION:
    'border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-300',
  DISCONNECTED: 'border-transparent bg-muted text-muted-foreground',
  ERROR:
    'border-transparent bg-destructive/15 text-destructive dark:text-red-300',
}

const PROVIDER_LABEL: Record<string, string> = {
  FACEBOOK: 'Facebook',
  INSTAGRAM: 'Instagram',
  TIKTOK: 'TikTok',
  YOUTUBE: 'YouTube',
  GOOGLE_ANALYTICS: 'Google Analytics',
  GOOGLE_ADS: 'Google Ads',
  GOOGLE_BUSINESS: 'Perfil da Empresa no Google',
  META: 'WhatsApp (Meta Cloud API)',
  ZAPI: 'WhatsApp (Z-API)',
  SLACK: 'Slack',
  GITHUB: 'GitHub',
  GITLAB: 'GitLab',
  APOLLO: 'Apollo.io',
  RESEND: 'Domínio de envio',
  WEBHOOK: 'Webhook',
  API_KEY: 'Chave de integração',
}

export function providerLabel(provider: string): string {
  return PROVIDER_LABEL[provider] ?? provider
}

export interface ReconnectFlash {
  status: 'connected' | 'error'
  reason: string | null
}

function StatusBadge({ view }: { view: IntegrationView }) {
  return (
    <Badge
      variant='outline'
      data-testid='integration-status-badge'
      className={BADGE_TONE[view.status]}
    >
      {view.statusLabel}
    </Badge>
  )
}

function IntegrationRow({
  view,
  canAct,
  workspaceSlug,
  busy,
  onReconnect,
  onSync,
}: {
  view: IntegrationView
  canAct: boolean
  workspaceSlug: string
  busy: boolean
  onReconnect: (view: IntegrationView) => void
  onSync: (view: IntegrationView) => void
}) {
  const lastSync = formatIntegrationDate(view.lastSyncAt)
  const lastAttempt = formatIntegrationDate(view.lastAttemptAt)
  const tokenExpiry = formatIntegrationDate(view.tokenExpiresAt)
  const attemptDiffers = lastAttempt && lastAttempt !== lastSync

  return (
    <li
      data-testid={`integration-row-${view.kind}-${view.id}`}
      data-status={view.status}
      className='flex min-w-0 flex-col gap-2 py-3 first:pt-0 last:pb-0'
    >
      <div className='flex flex-wrap items-center gap-2'>
        <span className='min-w-0 truncate text-sm font-medium'>
          {view.name}
        </span>
        <span className='text-xs text-muted-foreground'>
          {providerLabel(view.provider)}
        </span>
        <StatusBadge view={view} />
      </div>
      {view.reason ? (
        <p className='text-xs text-muted-foreground'>{view.reason}</p>
      ) : null}
      <dl className='grid gap-1 text-xs text-muted-foreground sm:grid-cols-2'>
        <div className='min-w-0'>
          <dt className='inline'>Última sincronização: </dt>
          <dd
            className='inline text-foreground'
            data-testid='integration-last-sync'
          >
            {lastSync ?? 'nunca'}
          </dd>
        </div>
        {attemptDiffers ? (
          <div className='min-w-0'>
            <dt className='inline'>Última tentativa: </dt>
            <dd className='inline text-foreground'>{lastAttempt}</dd>
          </div>
        ) : null}
        {view.lastError ? (
          <div className='min-w-0 sm:col-span-2'>
            <dt className='inline'>Último erro: </dt>
            <dd className='inline break-words text-foreground'>
              {view.lastError}
            </dd>
          </div>
        ) : null}
        {tokenExpiry ? (
          <div className='min-w-0'>
            <dt className='inline'>Token válido até: </dt>
            <dd className='inline text-foreground'>{tokenExpiry}</dd>
          </div>
        ) : null}
      </dl>
      <div className='flex flex-wrap items-center gap-2'>
        {canAct && view.canReconnect ? (
          <Button
            type='button'
            size='sm'
            variant={view.status === 'CONNECTED' ? 'outline' : 'default'}
            disabled={busy}
            onClick={() => onReconnect(view)}
          >
            Reconectar
          </Button>
        ) : null}
        {canAct && view.canSync ? (
          <Button
            type='button'
            size='sm'
            variant='outline'
            disabled={busy}
            onClick={() => onSync(view)}
          >
            <SteelIcon icon={RefreshIcon} strokeWidth={2} className='size-4' />
            Sincronizar agora
          </Button>
        ) : null}
        <Link
          href={`/${workspaceSlug}${view.manageUrl}`}
          className='text-xs text-muted-foreground underline-offset-4 hover:underline'
        >
          Gerenciar
        </Link>
      </div>
    </li>
  )
}

export function IntegrationStatusPanel({
  workspaceId,
  workspaceSlug,
  currentUserId,
  canManage,
  flash,
  navigate = (url: string) => window.location.assign(url),
}: {
  workspaceId: string
  workspaceSlug: string
  currentUserId: string
  canManage: boolean
  flash?: ReconnectFlash | null
  navigate?: (url: string) => void
}) {
  const { data, isLoading, isError } = useIntegrationStatuses(workspaceId)
  const { reconnect, sync } = useIntegrationStatusMutations(workspaceId)
  const flashed = useRef(false)

  useEffect(() => {
    if (!flash || flashed.current) return
    flashed.current = true
    if (flash.status === 'connected') {
      notify.success('Integração reconectada com sucesso.')
    } else {
      notify.error(
        flash.reason
          ? `Não foi possível reconectar a integração (${flash.reason}).`
          : 'Não foi possível reconectar a integração.',
      )
    }
  }, [flash])

  function handleReconnect(view: IntegrationView) {
    reconnect.mutate(view, {
      onSuccess: (outcome) => {
        if (outcome.redirectUrl) {
          if (outcome.strategy !== 'OAUTH_REDIRECT')
            notify.info(outcome.message)
          navigate(outcome.redirectUrl)
          return
        }
        if (outcome.ok) notify.success(outcome.message)
        else notify.error(outcome.message)
      },
      onError: (error) => notify.error(error.message),
    })
  }

  function handleSync(view: IntegrationView) {
    sync.mutate(view, {
      onSuccess: (outcome) =>
        outcome.ok
          ? notify.success(outcome.message)
          : notify.error(outcome.message),
      onError: (error) => notify.error(error.message),
    })
  }

  const busy = reconnect.isPending || sync.isPending
  const groups = new Map<IntegrationKind, IntegrationView[]>()
  for (const view of data ?? []) {
    groups.set(view.kind, [...(groups.get(view.kind) ?? []), view])
  }

  return (
    <section
      aria-label='Status das integrações'
      data-testid='integration-status-panel'
      className='flex flex-col gap-4'
    >
      {isLoading ? (
        <p className='text-sm text-muted-foreground'>Carregando integrações…</p>
      ) : isError ? (
        <p className='text-sm text-destructive'>
          Não foi possível carregar o status das integrações.
        </p>
      ) : groups.size === 0 ? (
        <p className='text-sm text-muted-foreground'>
          Nenhuma integração conectada ainda.
        </p>
      ) : (
        [...groups.entries()].map(([kind, views]) => (
          <Card key={kind}>
            <CardHeader>
              <CardTitle>{INTEGRATION_REGISTRY[kind].label}</CardTitle>
              <CardDescription>
                {views.length} {views.length === 1 ? 'conexão' : 'conexões'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className={cn('flex flex-col divide-y')}>
                {views.map((view) => (
                  <IntegrationRow
                    key={view.id}
                    view={view}
                    workspaceSlug={workspaceSlug}
                    busy={busy}
                    canAct={canManage || view.ownerId === currentUserId}
                    onReconnect={handleReconnect}
                    onSync={handleSync}
                  />
                ))}
              </ul>
            </CardContent>
          </Card>
        ))
      )}
    </section>
  )
}
