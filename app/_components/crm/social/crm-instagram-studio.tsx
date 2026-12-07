'use client'

import {
  Analytics01Icon,
  Bookmark01Icon,
  Comment01Icon,
  EyeIcon,
  FavouriteIcon,
  InstagramIcon,
  PencilEdit02Icon,
  PlayIcon,
  Share08Icon,
  UserMultipleIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { CrmMetricCard } from '@/app/_components/crm/section/crm-metric-card'
import { CrmSidePanel } from '@/app/_components/crm/section/crm-side-panel'
import { SteelIcon } from '@/components/icon/icon'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { notify } from '@/lib/notify'
import {
  isCrmSocialReconnectError,
  useCrmInstagramMedia,
  useCrmInstagramOverview,
  useCrmInstagramStories,
  useDeleteCrmInstagramMedia,
} from '@/src/hooks/use-crm-social-instagram'
import type {
  CrmInstagramActiveStory,
  CrmInstagramInsightsRange,
  CrmInstagramMedia,
  CrmInstagramPostType,
} from '@/src/schemas/crm-social-instagram.schema'
import { InstagramAnalyticsPanel } from './instagram/instagram-analytics-panel'
import { InstagramPostPanel } from './instagram/instagram-post-panel'

const _nf = new Intl.NumberFormat('pt-BR')

const _RANGES: { value: CrmInstagramInsightsRange; label: string }[] = [
  { value: '7d', label: '7 dias' },
  { value: '28d', label: '28 dias' },
  { value: '90d', label: '90 dias' },
]

const _POST_TYPES: CrmInstagramPostType[] = ['FEED', 'REELS', 'STORIES']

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
        <SteelIcon icon={InstagramIcon} className='size-6' />
      </div>
      <div className='space-y-1.5'>
        <h2 className='font-heading font-semibold text-xl tracking-tight'>
          Conecte o Instagram
        </h2>
        <p className='text-muted-foreground text-sm'>{message}</p>
      </div>
      <a
        href={`/api/workspaces/${workspaceId}/crm/social/instagram/connect`}
        className={buttonVariants()}
      >
        Conectar conta
      </a>
    </div>
  )
}

function StoryCard({
  story,
  deleting,
  onDelete,
}: {
  story: CrmInstagramActiveStory
  deleting: boolean
  onDelete: () => void
}) {
  const date = story.timestamp
    ? new Date(story.timestamp).toLocaleDateString('pt-BR', {
        day: 'numeric',
        month: 'short',
      })
    : null

  return (
    <Card className='group relative shrink-0 overflow-hidden p-0'>
      <div className='aspect-[9/16] w-28 bg-muted'>
        {story.mediaUrl ? (
          <img src={story.mediaUrl} alt='' className='size-full object-cover' />
        ) : (
          <div className='flex size-full items-center justify-center text-muted-foreground/30'>
            <SteelIcon icon={InstagramIcon} className='size-6' />
          </div>
        )}
      </div>
      <div className='absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/70 to-transparent px-1.5 pt-4 pb-1 text-[10px] text-white'>
        {date && <span>{date}</span>}
        <span className='flex items-center gap-0.5 tabular-nums'>
          <SteelIcon icon={EyeIcon} className='size-2.5' />
          {story.reach}
        </span>
      </div>
      <AlertDialog>
        <AlertDialogTrigger
          render={
            <button
              type='button'
              className='absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-black/60 text-white opacity-0 transition-opacity hover:bg-black/80 group-hover:opacity-100'
              aria-label='Excluir story'
            >
              ×
            </button>
          }
        />
        <AlertDialogContent size='sm'>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir story</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita — a story será removida do
              Instagram.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant='destructive'
              disabled={deleting}
              onClick={onDelete}
            >
              {deleting ? 'Excluindo…' : 'Excluir'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

function InstagramMediaModal({
  item,
  username,
  avatarUrl,
  deleting,
  onDelete,
}: {
  item: CrmInstagramMedia
  username: string
  avatarUrl?: string | null
  deleting: boolean
  onDelete: () => void
}) {
  const date = item.timestamp
    ? new Date(item.timestamp).toLocaleDateString('pt-BR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : null

  return (
    <div className='flex h-full flex-col overflow-hidden rounded-xl md:flex-row'>
      <div className='relative flex min-h-[260px] items-center justify-center bg-black md:min-h-0 md:w-[58%]'>
        {item.mediaType === 'VIDEO' && item.mediaUrl ? (
          // biome-ignore lint/a11y/useMediaCaption: mídia do Instagram não fornece faixas de legenda
          <video
            src={item.mediaUrl}
            poster={item.thumbnailUrl ?? undefined}
            controls
            autoPlay
            className='max-h-[65vh] w-full'
          />
        ) : item.mediaUrl ? (
          <img
            src={item.mediaUrl}
            alt={item.caption ?? ''}
            className='max-h-[65vh] w-full object-contain'
          />
        ) : (
          <div className='flex flex-col items-center justify-center gap-2 text-white/20'>
            <SteelIcon icon={InstagramIcon} className='size-14' />
          </div>
        )}
      </div>

      <div className='flex min-h-0 flex-col md:w-[42%]'>
        <div className='flex shrink-0 items-center gap-2.5 border-b border-border/60 px-4 py-3'>
          <div className='rounded-full bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600 p-0.5'>
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={username}
                className='size-9 rounded-full border-2 border-background object-cover'
              />
            ) : (
              <div className='flex size-9 items-center justify-center rounded-full bg-background'>
                <SteelIcon
                  icon={InstagramIcon}
                  className='size-4 text-pink-500'
                />
              </div>
            )}
          </div>
          <span className='font-semibold text-sm'>{username}</span>
        </div>

        <div className='min-h-0 flex-1 overflow-y-auto p-4'>
          {item.caption ? (
            <p className='text-sm leading-relaxed'>
              <span className='font-semibold'>{username}</span> {item.caption}
            </p>
          ) : null}
          {date && (
            <p className='mt-3 text-muted-foreground text-xs uppercase tracking-wide'>
              {date}
            </p>
          )}
        </div>

        <div className='shrink-0 space-y-3 border-t border-border/60 px-4 py-3'>
          <div className='flex items-center gap-4'>
            <SteelIcon icon={FavouriteIcon} className='size-6' />
            <SteelIcon icon={Comment01Icon} className='size-6' />
            <SteelIcon icon={Share08Icon} className='size-6' />
            <SteelIcon icon={Bookmark01Icon} className='ml-auto size-6' />
          </div>
          {item.permalink && (
            <a
              href={item.permalink}
              target='_blank'
              rel='noreferrer'
              className={`${buttonVariants({ variant: 'outline', size: 'sm' })} block w-full text-center`}
            >
              Abrir no Instagram
            </a>
          )}

          <AlertDialog>
            <AlertDialogTrigger
              render={
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  className='w-full text-destructive hover:text-destructive'
                >
                  Excluir publicação
                </Button>
              }
            />
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Excluir publicação</AlertDialogTitle>
                <AlertDialogDescription>
                  Esta ação não pode ser desfeita — a publicação será removida
                  do Instagram.
                  {item.mediaType === 'CAROUSEL_ALBUM' &&
                    ' O álbum inteiro será excluído (não é possível remover apenas um item do carrossel).'}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={deleting}>
                  Cancelar
                </AlertDialogCancel>
                <AlertDialogAction
                  variant='destructive'
                  disabled={deleting}
                  onClick={onDelete}
                >
                  {deleting ? 'Excluindo…' : 'Excluir'}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
    </div>
  )
}

export function CrmInstagramStudio({
  workspaceId,
  connectionId,
}: {
  workspaceId: string
  connectionId?: string
}) {
  const [selectedMedia, setSelectedMedia] = useState<CrmInstagramMedia | null>(
    null,
  )

  const overviewQuery = useCrmInstagramOverview(workspaceId, connectionId)
  const mediaQuery = useCrmInstagramMedia(workspaceId, connectionId)
  const storiesQuery = useCrmInstagramStories(workspaceId, connectionId)
  const deleteMedia = useDeleteCrmInstagramMedia(workspaceId, connectionId)

  const overview = overviewQuery.data
  const media = mediaQuery.data
  const stories = storiesQuery.data

  if (overviewQuery.isLoading) {
    return (
      <div className='mx-auto h-full w-full max-w-4xl space-y-6 overflow-y-auto p-6'>
        <Skeleton className='h-20 w-full' />
        <div className='grid grid-cols-3 gap-3'>
          <Skeleton className='h-20' />
          <Skeleton className='h-20' />
          <Skeleton className='h-20' />
        </div>
        <Skeleton className='h-72 w-full' />
      </div>
    )
  }

  if (!overview && isCrmSocialReconnectError(overviewQuery.error)) {
    return (
      <div className='h-full overflow-y-auto p-6'>
        <ReconnectNotice
          workspaceId={workspaceId}
          message={overviewQuery.error.message}
        />
      </div>
    )
  }

  if (!overview) {
    return (
      <div className='h-full overflow-y-auto p-6 text-center text-muted-foreground text-sm'>
        {overviewQuery.error instanceof Error
          ? overviewQuery.error.message
          : 'Não foi possível carregar o perfil.'}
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

  return (
    <>
      <CrmSidePanel
        storageKey={`steel:crm-instagram-panel:${workspaceId}`}
        wideTabs={['post', 'analytics']}
        tabs={[
          {
            id: 'post',
            label: 'Post',
            icon: PencilEdit02Icon,
            content: (
              <InstagramPostPanel
                workspaceId={workspaceId}
                connectionId={connectionId}
                username={overview.username}
                avatarUrl={overview.profilePictureUrl}
              />
            ),
          },
          {
            id: 'analytics',
            label: 'Analytics',
            icon: Analytics01Icon,
            content: (
              <InstagramAnalyticsPanel
                workspaceId={workspaceId}
                connectionId={connectionId}
              />
            ),
          },
        ]}
      >
        <div className='mx-auto w-full max-w-4xl space-y-6 p-6'>
          <header className='flex items-center gap-4'>
            {overview.profilePictureUrl ? (
              <img
                src={overview.profilePictureUrl}
                alt={overview.username}
                className='size-16 rounded-full border border-border/70'
              />
            ) : (
              <div className='flex size-16 items-center justify-center rounded-full bg-pink-500/10 text-pink-500'>
                <SteelIcon icon={InstagramIcon} className='size-7' />
              </div>
            )}
            <div className='min-w-0'>
              <h2 className='truncate font-heading font-semibold text-xl tracking-tight'>
                @{overview.username}
              </h2>
              {overview.name ? (
                <p className='truncate text-muted-foreground text-sm'>
                  {overview.name}
                </p>
              ) : null}
              {overview.biography ? (
                <p className='mt-1 line-clamp-2 text-muted-foreground text-xs'>
                  {overview.biography}
                </p>
              ) : null}
            </div>
          </header>

          <div className='grid grid-cols-3 gap-3'>
            <CrmMetricCard
              icon={UserMultipleIcon}
              label='Seguidores'
              value={overview.followersCount}
            />
            <CrmMetricCard
              icon={UserMultipleIcon}
              label='Seguindo'
              value={overview.followsCount}
            />
            <CrmMetricCard
              icon={Analytics01Icon}
              label='Publicações'
              value={overview.mediaCount}
            />
          </div>

          {media && media.media.length > 0 ? (
            <div className='grid grid-cols-3 gap-1 sm:gap-2'>
              {media.media.map((item) => {
                const imgSrc =
                  item.mediaType === 'VIDEO' ? item.thumbnailUrl : item.mediaUrl
                return (
                  <button
                    key={item.id}
                    type='button'
                    onClick={() => setSelectedMedia(item)}
                    className='block w-full cursor-pointer rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring'
                  >
                    <Card className='group relative overflow-hidden p-0'>
                      <div className='aspect-square w-full bg-muted'>
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={item.caption ?? ''}
                            className='size-full object-cover transition-transform group-hover:scale-[1.03]'
                          />
                        ) : (
                          <div className='flex size-full items-center justify-center text-muted-foreground/30'>
                            <SteelIcon
                              icon={InstagramIcon}
                              className='size-8'
                            />
                          </div>
                        )}
                        {item.mediaType === 'VIDEO' && (
                          <div className='absolute inset-0 flex items-center justify-center'>
                            <div className='flex size-8 items-center justify-center rounded-full bg-black/50 text-white'>
                              <SteelIcon icon={PlayIcon} className='size-4' />
                            </div>
                          </div>
                        )}
                        {item.mediaType === 'CAROUSEL_ALBUM' && (
                          <div className='absolute top-2 right-2'>
                            <div className='flex size-5 items-center justify-center rounded bg-black/50'>
                              <SteelIcon
                                icon={Analytics01Icon}
                                className='size-3 text-white'
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </Card>
                  </button>
                )
              })}
            </div>
          ) : media && media.media.length === 0 ? (
            <Card className='px-4 py-10 text-center text-muted-foreground text-sm'>
              <SteelIcon
                icon={InstagramIcon}
                className='mx-auto mb-2 size-6 opacity-60'
              />
              Nenhuma publicação recente.
            </Card>
          ) : null}

          {stories && stories.stories.length > 0 && (
            <div className='space-y-2 border-t border-border/60 pt-4'>
              <h3 className='font-heading font-semibold text-base tracking-tight'>
                Stories ativas
              </h3>
              <div className='flex gap-2 overflow-x-auto pb-1'>
                {stories.stories.map((story) => (
                  <StoryCard
                    key={story.id}
                    story={story}
                    deleting={
                      deleteMedia.isPending &&
                      deleteMedia.variables === story.id
                    }
                    onDelete={() => {
                      deleteMedia.mutate(story.id, {
                        onSuccess: () => notify.success('Story excluída.'),
                        onError: (error) =>
                          notify.error(error, 'Falha ao excluir a story'),
                      })
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </CrmSidePanel>

      <Dialog
        open={selectedMedia !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedMedia(null)
        }}
      >
        <DialogContent className='max-h-[85vh] gap-0 overflow-hidden p-0 sm:max-w-3xl'>
          {selectedMedia && (
            <InstagramMediaModal
              item={selectedMedia}
              username={overview.username}
              avatarUrl={overview.profilePictureUrl}
              deleting={
                deleteMedia.isPending &&
                deleteMedia.variables === selectedMedia.id
              }
              onDelete={() => {
                deleteMedia.mutate(selectedMedia.id, {
                  onSuccess: () => {
                    notify.success('Publicação excluída.')
                    setSelectedMedia(null)
                  },
                  onError: (error) =>
                    notify.error(error, 'Falha ao excluir a publicação'),
                })
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
