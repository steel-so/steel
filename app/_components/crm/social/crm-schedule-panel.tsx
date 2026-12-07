'use client'

import {
  Add01Icon,
  Calendar01Icon,
  Delete02Icon,
  SentIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useMemo, useState } from 'react'
import {
  Composer,
  connectedPublishablePlatforms,
  RescheduleButton,
} from '@/app/_components/crm/crm-social-schedule-studio'
import { PanelEmpty } from '@/app/_components/crm/social/crm-panel-parts'
import { CRM_SOCIAL_PLATFORM_META } from '@/app/_components/crm/social/social-platform-meta'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm-action'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import {
  useCancelCrmScheduledPost,
  useCrmScheduledPosts,
  useCrmSocialConnections,
  useDeleteCrmScheduledPost,
  usePublishCrmScheduledPost,
} from '@/src/hooks/use-crm-social'
import type {
  CrmScheduledPostDTO,
  CrmScheduledPostStatusDTO,
} from '@/types/crm-social'

const STATUS_LABEL: Record<CrmScheduledPostStatusDTO, string> = {
  DRAFT: 'Rascunho',
  SCHEDULED: 'Agendado',
  PUBLISHING: 'Publicando',
  PUBLISHED: 'Publicado',
  PARTIALLY_FAILED: 'Parcial',
  FAILED: 'Falhou',
  CANCELED: 'Cancelado',
}

const STATUS_DOT: Record<CrmScheduledPostStatusDTO, string> = {
  DRAFT: 'bg-muted-foreground/50',
  SCHEDULED: 'bg-blue-500',
  PUBLISHING: 'bg-amber-500',
  PUBLISHED: 'bg-green-500',
  PARTIALLY_FAILED: 'bg-orange-500',
  FAILED: 'bg-destructive',
  CANCELED: 'bg-muted-foreground/50',
}

const timeFmt = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
})
const dayFmt = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
})

function postDate(post: CrmScheduledPostDTO) {
  return new Date(post.scheduledFor ?? post.publishedAt ?? post.createdAt)
}

function dayKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

function dayLabel(date: Date) {
  const today = new Date()
  const tomorrow = new Date()
  tomorrow.setDate(today.getDate() + 1)
  if (dayKey(date) === dayKey(today)) return 'Hoje'
  if (dayKey(date) === dayKey(tomorrow)) return 'Amanhã'
  return dayFmt.format(date)
}

function PostRow({
  post,
  workspaceId,
  onCancel,
  onPublish,
  onDelete,
  busy,
}: {
  post: CrmScheduledPostDTO
  workspaceId: string
  onCancel: () => void
  onPublish: () => void
  onDelete: () => void
  busy: boolean
}) {
  const [open, setOpen] = useState(false)
  const canCancel =
    post.status === 'SCHEDULED' ||
    post.status === 'FAILED' ||
    post.status === 'PARTIALLY_FAILED'
  const canPublishNow =
    post.status !== 'PUBLISHED' && post.status !== 'PUBLISHING'

  return (
    <li className='overflow-hidden rounded-xl border border-border/70 bg-background transition-colors hover:border-border'>
      <button
        type='button'
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className='flex w-full items-start gap-2.5 p-2.5 text-left outline-none'
      >
        <span className='w-10 shrink-0 pt-px font-medium text-[12px] text-muted-foreground tabular-nums'>
          {timeFmt.format(postDate(post))}
        </span>
        <span className='min-w-0 flex-1 space-y-1.5'>
          <span
            className={cn(
              'block text-[13px] leading-snug',
              open ? 'whitespace-pre-wrap break-words' : 'line-clamp-2',
            )}
          >
            {post.title || post.content || 'Post sem texto'}
          </span>
          <span className='flex flex-wrap items-center gap-x-2.5 gap-y-1'>
            <span className='flex items-center gap-1 text-[11px] text-muted-foreground'>
              <span
                className={cn('size-1.5 rounded-full', STATUS_DOT[post.status])}
              />
              {STATUS_LABEL[post.status]}
            </span>
            <span className='flex items-center gap-1'>
              {post.targets?.map((target) => {
                const meta = CRM_SOCIAL_PLATFORM_META.find(
                  (m) => m.platform === target.platform,
                )
                if (!meta) return null
                return (
                  <span
                    key={target.id}
                    title={target.error ?? meta.label}
                    className={cn(
                      'flex size-4 items-center justify-center rounded',
                      meta.color,
                      target.status === 'FAILED' && 'ring-1 ring-destructive',
                    )}
                  >
                    <SteelIcon
                      icon={meta.icon}
                      size={10}
                      strokeWidth={2}
                      className='text-white'
                    />
                  </span>
                )
              })}
            </span>
            {post.media && post.media.length > 0 ? (
              <span className='text-[11px] text-muted-foreground'>
                {post.media.length} mídia(s)
              </span>
            ) : null}
          </span>
        </span>
      </button>
      {open ? (
        <div className='space-y-2 border-border/60 border-t bg-muted/20 p-2.5'>
          {post.lastError ? (
            <p className='text-destructive text-xs'>{post.lastError}</p>
          ) : null}
          <div className='flex flex-wrap items-center gap-1.5'>
            {canPublishNow ? (
              <Button
                variant='outline'
                size='xs'
                onClick={onPublish}
                disabled={busy}
              >
                <SteelIcon icon={SentIcon} strokeWidth={2} />
                Publicar agora
              </Button>
            ) : null}
            {canCancel ? (
              <RescheduleButton workspaceId={workspaceId} postId={post.id} />
            ) : null}
            <div className='ml-auto flex items-center gap-0.5'>
              {canCancel ? (
                <ConfirmAction
                  trigger={
                    <Button variant='ghost' size='xs' disabled={busy}>
                      Cancelar
                    </Button>
                  }
                  title='Cancelar este agendamento?'
                  description='A publicação não será feita no horário marcado.'
                  confirmLabel='Cancelar agendamento'
                  cancelLabel='Voltar'
                  onConfirm={onCancel}
                />
              ) : null}
              <ConfirmAction
                trigger={
                  <Button
                    variant='ghost'
                    size='icon-xs'
                    aria-label='Excluir publicação'
                    title='Excluir'
                    className='text-muted-foreground hover:text-destructive'
                  >
                    <SteelIcon icon={Delete02Icon} strokeWidth={2} />
                  </Button>
                }
                title='Excluir esta publicação?'
                description='Ela sai da lista e não poderá ser recuperada.'
                onConfirm={onDelete}
              />
            </div>
          </div>
        </div>
      ) : null}
    </li>
  )
}

export function CrmSchedulePanel({ workspaceId }: { workspaceId: string }) {
  const { data: posts, isLoading, refetch } = useCrmScheduledPosts(workspaceId)
  const { data: connections } = useCrmSocialConnections(workspaceId)
  const deletePost = useDeleteCrmScheduledPost(workspaceId)
  const publishPost = usePublishCrmScheduledPost(workspaceId)
  const cancelPost = useCancelCrmScheduledPost(workspaceId)
  const [composerOpen, setComposerOpen] = useState(false)

  const connected = useMemo(
    () => connectedPublishablePlatforms(connections),
    [connections],
  )

  const groups = useMemo(() => {
    const sorted = [...(posts ?? [])].sort(
      (a, b) => postDate(a).getTime() - postDate(b).getTime(),
    )
    const map = new Map<
      string,
      { label: string; posts: CrmScheduledPostDTO[] }
    >()
    for (const post of sorted) {
      const date = postDate(post)
      const key = dayKey(date)
      const group = map.get(key) ?? { label: dayLabel(date), posts: [] }
      group.posts.push(post)
      map.set(key, group)
    }
    return [...map.entries()]
  }, [posts])

  async function run(action: () => Promise<unknown>, success: string) {
    try {
      await action()
      notify.success(success)
    } catch (err) {
      notify.error(err)
    }
  }

  const busy =
    deletePost.isPending || publishPost.isPending || cancelPost.isPending

  return (
    <div className='flex flex-col gap-3'>
      <div className='flex items-center justify-between gap-2'>
        <div>
          <h3 className='font-semibold text-sm leading-tight'>Agendamentos</h3>
          <p className='text-[11px] text-muted-foreground'>
            Componha uma vez, publique em várias redes
          </p>
        </div>
        <Button size='sm' onClick={() => setComposerOpen(true)}>
          <SteelIcon icon={Add01Icon} strokeWidth={2} />
          Agendar post
        </Button>
      </div>

      {isLoading ? (
        <div className='space-y-2'>
          <Skeleton className='h-16 w-full rounded-xl' />
          <Skeleton className='h-16 w-full rounded-xl' />
        </div>
      ) : groups.length === 0 ? (
        <PanelEmpty
          icon={Calendar01Icon}
          title='Nada agendado ainda'
          description='Escreva um post, escolha as redes e defina quando publicar.'
        />
      ) : (
        <div data-tour='crm-social-queue' className='space-y-4'>
          {groups.map(([key, group]) => (
            <section key={key} className='space-y-1.5'>
              <h4 className='px-0.5 font-medium text-[11px] text-muted-foreground uppercase tracking-wide'>
                {group.label}
              </h4>
              <ul className='space-y-2'>
                {group.posts.map((post) => (
                  <PostRow
                    key={post.id}
                    post={post}
                    workspaceId={workspaceId}
                    busy={busy}
                    onCancel={() =>
                      run(
                        () => cancelPost.mutateAsync(post.id),
                        'Post cancelado',
                      )
                    }
                    onPublish={() =>
                      run(
                        () => publishPost.mutateAsync(post.id),
                        'Tentativa de publicação registrada',
                      )
                    }
                    onDelete={() =>
                      run(
                        () => deletePost.mutateAsync(post.id),
                        'Post removido',
                      )
                    }
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <Dialog open={composerOpen} onOpenChange={setComposerOpen}>
        <DialogContent className='max-h-[90vh] gap-4 overflow-y-auto sm:max-w-xl'>
          <DialogHeader>
            <DialogTitle>Agendar post</DialogTitle>
            <DialogDescription>
              Publique agora ou escolha a data e hora.
            </DialogDescription>
          </DialogHeader>
          <Composer
            bare
            workspaceId={workspaceId}
            connected={connected}
            onCreated={() => {
              setComposerOpen(false)
              refetch()
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  )
}
