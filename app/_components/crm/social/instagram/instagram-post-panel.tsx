'use client'

import {
  Calendar01Icon,
  ImageAdd02Icon,
  SentIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useRef, useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { AiTextarea } from '@/components/ui/ai-text-field'
import { Button } from '@/components/ui/button'
import { GhostAiProvider } from '@/components/ui/ghost-ai'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import { useCreateCrmScheduledPost } from '@/src/hooks/use-crm-social'
import {
  CrmSocialApiError,
  isCrmSocialReconnectError,
  usePublishCrmInstagramPost,
} from '@/src/hooks/use-crm-social-instagram'
import { useCrmTextAi } from '@/src/hooks/use-crm-text-ai'
import {
  CRM_INSTAGRAM_POST_TYPE_LABELS,
  type CrmInstagramPostType,
} from '@/src/schemas/crm-social-instagram.schema'
import { InstagramPostPreview } from './instagram-post-preview'

const POST_TYPES: CrmInstagramPostType[] = ['FEED', 'REELS', 'STORIES']
const CAPTION_LIMIT = 2200

const MEDIA_HINT: Record<CrmInstagramPostType, string> = {
  FEED: 'Imagem JPEG ou PNG, até 10 MB.',
  REELS: 'Vídeo obrigatório. A capa é opcional.',
  STORIES: 'Imagem (até 10 MB) ou vídeo (até 256 MB). Fica 24 h no ar.',
}

const MEDIA_ACCEPT: Record<CrmInstagramPostType, string> = {
  FEED: 'image/*',
  REELS: 'video/*',
  STORIES: 'image/*,video/*',
}

function toLocalInputValue(date: Date): string {
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 16)
}

/**
 * Publish / schedule form of the Instagram side panel. The form and the
 * live preview sit side by side once the panel is wide (container query) and
 * stack when it is narrow.
 */
export function InstagramPostPanel({
  workspaceId,
  connectionId,
  username,
  avatarUrl,
}: {
  workspaceId: string
  connectionId?: string
  username: string
  avatarUrl?: string | null
}) {
  const publish = usePublishCrmInstagramPost(workspaceId, connectionId)
  const schedule = useCreateCrmScheduledPost(workspaceId)
  const assistText = useCrmTextAi(workspaceId, 'SOCIAL', () => ({
    platform: `Instagram · ${CRM_INSTAGRAM_POST_TYPE_LABELS[postType]}`,
  }))

  const mediaRef = useRef<HTMLInputElement>(null)
  const coverRef = useRef<HTMLInputElement>(null)
  const [postType, setPostType] = useState<CrmInstagramPostType>('FEED')
  const [caption, setCaption] = useState('')
  const [media, setMedia] = useState<File | undefined>()
  const [cover, setCover] = useState<File | undefined>()
  const [mode, setMode] = useState<'now' | 'schedule'>('now')
  const [scheduledFor, setScheduledFor] = useState('')

  const pending = publish.isPending || schedule.isPending
  const isVideo = media?.type.startsWith('video/') ?? false

  function reset() {
    setCaption('')
    setMedia(undefined)
    setCover(undefined)
    setScheduledFor('')
    if (mediaRef.current) mediaRef.current.value = ''
    if (coverRef.current) coverRef.current.value = ''
  }

  function validate(): string | null {
    if (!media) return 'Anexe uma mídia: o Instagram exige mídia para publicar.'
    if (postType === 'REELS' && !isVideo) return 'Reels exige um vídeo.'
    if (postType === 'FEED' && isVideo) {
      return 'Publicação no feed exige uma imagem.'
    }
    if (mode === 'schedule') {
      if (!scheduledFor) return 'Informe a data e a hora do agendamento.'
      if (new Date(scheduledFor).getTime() <= Date.now()) {
        return 'O agendamento deve estar no futuro.'
      }
    }
    return null
  }

  async function submit() {
    const problem = validate()
    if (problem || !media) {
      notify.error(problem ?? 'Anexe uma mídia.')
      return
    }

    try {
      if (mode === 'schedule') {
        await schedule.mutateAsync({
          content: caption,
          mode: 'schedule',
          scheduledFor: new Date(scheduledFor).toISOString(),
          platforms: ['INSTAGRAM'],
          options: { instagram: { postType } },
          media: [media],
        })
        notify.success('Post agendado.')
      } else {
        const form = new FormData()
        form.set('postType', postType)
        form.set('caption', caption)
        form.set(isVideo ? 'video' : 'image', media)
        if (postType === 'REELS' && cover) form.set('cover', cover)
        if (connectionId) form.set('connectionId', connectionId)
        await publish.mutateAsync(form)
        notify.success('Publicado no Instagram.')
      }
      reset()
    } catch (error) {
      if (
        error instanceof CrmSocialApiError &&
        isCrmSocialReconnectError(error)
      ) {
        notify.error(`${error.message} Reconecte a conta nas configurações.`)
      } else {
        notify.error(error, 'Falha ao publicar')
      }
    }
  }

  return (
    <div className='@container space-y-5'>
      <div className='grid gap-5 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]'>
        <GhostAiProvider assist={assistText}>
          <div className='space-y-5'>
            <div
              role='tablist'
              aria-label='Tipo de publicação'
              className='grid grid-cols-3 gap-0.5 rounded-lg bg-muted p-0.5'
            >
              {POST_TYPES.map((type) => (
                <button
                  key={type}
                  type='button'
                  role='tab'
                  aria-selected={postType === type}
                  onClick={() => setPostType(type)}
                  className={cn(
                    'h-8 rounded-md font-medium text-xs transition-all',
                    postType === type
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {CRM_INSTAGRAM_POST_TYPE_LABELS[type]}
                </button>
              ))}
            </div>

            <div className='space-y-1.5'>
              <Label>Mídia</Label>
              <label
                htmlFor='ig-post-media'
                className={cn(
                  'flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-7 text-center transition-colors',
                  media
                    ? 'border-primary/40 bg-primary/5'
                    : 'border-border hover:bg-muted/50',
                )}
              >
                <SteelIcon
                  icon={ImageAdd02Icon}
                  size={22}
                  strokeWidth={1.75}
                  className='text-muted-foreground'
                />
                <span className='max-w-full truncate font-medium text-sm'>
                  {media ? media.name : 'Clique para enviar a mídia'}
                </span>
                <span className='text-muted-foreground text-xs'>
                  {MEDIA_HINT[postType]}
                </span>
              </label>
              <Input
                ref={mediaRef}
                id='ig-post-media'
                type='file'
                accept={MEDIA_ACCEPT[postType]}
                className='sr-only'
                onChange={(event) => setMedia(event.target.files?.[0])}
              />
            </div>

            {postType === 'REELS' && mode === 'now' ? (
              <div className='space-y-1.5'>
                <Label htmlFor='ig-post-cover'>Capa (opcional)</Label>
                <Input
                  ref={coverRef}
                  id='ig-post-cover'
                  type='file'
                  accept='image/*'
                  onChange={(event) => setCover(event.target.files?.[0])}
                />
              </div>
            ) : null}

            <div className='space-y-1.5'>
              <div className='flex items-center justify-between'>
                <Label htmlFor='ig-post-caption'>Legenda</Label>
                <span className='text-muted-foreground text-xs tabular-nums'>
                  {caption.length}/{CAPTION_LIMIT}
                </span>
              </div>
              <AiTextarea
                id='ig-post-caption'
                aiLabel='Legenda'
                rows={6}
                maxLength={CAPTION_LIMIT}
                placeholder='Escreva a legenda…'
                value={caption}
                onChange={(event) => setCaption(event.target.value)}
              />
            </div>

            <div className='space-y-2'>
              <Label>Quando publicar</Label>
              <div className='grid grid-cols-2 gap-0.5 rounded-lg bg-muted p-0.5'>
                {(['now', 'schedule'] as const).map((value) => (
                  <button
                    key={value}
                    type='button'
                    aria-pressed={mode === value}
                    onClick={() => {
                      setMode(value)
                      if (value === 'schedule' && !scheduledFor) {
                        setScheduledFor(
                          toLocalInputValue(new Date(Date.now() + 3_600_000)),
                        )
                      }
                    }}
                    className={cn(
                      'h-8 rounded-md font-medium text-xs transition-all',
                      mode === value
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {value === 'now' ? 'Agora' : 'Agendar'}
                  </button>
                ))}
              </div>
              {mode === 'schedule' ? (
                <Input
                  type='datetime-local'
                  value={scheduledFor}
                  min={toLocalInputValue(new Date())}
                  onChange={(event) => setScheduledFor(event.target.value)}
                />
              ) : null}
              {mode === 'schedule' ? (
                <p className='text-muted-foreground text-xs'>
                  Posts agendados saem pela conta principal do workspace.
                </p>
              ) : null}
            </div>
          </div>
        </GhostAiProvider>

        <div className='space-y-2 @2xl:sticky @2xl:top-0 @2xl:self-start'>
          <Label className='text-muted-foreground'>Pré-visualização</Label>
          <InstagramPostPreview
            username={username}
            avatarUrl={avatarUrl}
            caption={caption}
            previewFile={media}
          />
        </div>
      </div>

      <Button
        type='button'
        className='w-full'
        disabled={pending}
        onClick={submit}
      >
        <SteelIcon
          icon={mode === 'now' ? SentIcon : Calendar01Icon}
          strokeWidth={2}
        />
        {pending
          ? 'Enviando…'
          : mode === 'now'
            ? 'Publicar agora'
            : 'Agendar publicação'}
      </Button>
    </div>
  )
}
