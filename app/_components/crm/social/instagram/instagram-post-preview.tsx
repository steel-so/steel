import {
  Bookmark01Icon,
  Comment01Icon,
  FavouriteIcon,
  InstagramIcon,
  Share08Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useEffect, useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'

export function InstagramPostPreview({
  username,
  avatarUrl,
  caption,
  previewFile,
}: {
  username: string
  avatarUrl?: string | null
  caption: string
  previewFile?: File
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!previewFile) {
      setPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(previewFile)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [previewFile])

  const isVideo = previewFile?.type.startsWith('video/')

  return (
    <div className='w-full overflow-hidden rounded-xl border border-border/70 bg-background shadow-sm'>
      <div className='flex items-center gap-2.5 px-3 py-3'>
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
                className='size-5 text-pink-500'
              />
            </div>
          )}
        </div>
        <span className='font-semibold text-sm'>{username || 'username'}</span>
        <span className='ml-auto select-none text-lg text-muted-foreground leading-none'>
          ···
        </span>
      </div>

      <div className='aspect-square w-full bg-muted'>
        {previewUrl ? (
          isVideo ? (
            // biome-ignore lint/a11y/useMediaCaption: preview local, sem faixa de legenda disponível
            <video
              src={previewUrl}
              className='size-full object-cover'
              controls
            />
          ) : (
            <img
              src={previewUrl}
              alt='preview'
              className='size-full object-cover'
            />
          )
        ) : (
          <div className='flex size-full flex-col items-center justify-center gap-3 text-muted-foreground/30'>
            <SteelIcon icon={InstagramIcon} className='size-14' />
            <span className='text-sm'>Selecione uma mídia</span>
          </div>
        )}
      </div>

      <div className='space-y-2.5 px-3 py-3'>
        <div className='flex items-center gap-4'>
          <SteelIcon icon={FavouriteIcon} className='size-6' />
          <SteelIcon icon={Comment01Icon} className='size-6' />
          <SteelIcon icon={Share08Icon} className='size-6' />
          <SteelIcon icon={Bookmark01Icon} className='ml-auto size-6' />
        </div>
        {caption ? (
          <p className='break-words text-sm leading-snug'>
            <span className='font-semibold'>{username}</span>{' '}
            <span className='line-clamp-3'>{caption}</span>
          </p>
        ) : (
          <p className='text-muted-foreground/40 text-sm italic'>
            A legenda aparecerá aqui…
          </p>
        )}
      </div>
    </div>
  )
}
