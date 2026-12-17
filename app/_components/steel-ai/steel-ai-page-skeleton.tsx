import { Skeleton } from '@/components/ui/skeleton'
import { SteelAiTopBar } from './steel-ai-top-bar'
import { SteelAiTranscriptSkeleton } from './steel-ai-transcript'

export type SteelAiPageSkeletonVariant = 'welcome' | 'list' | 'detail' | 'chat'

/**
 * Placeholder shown while a Steel AI route (new chat, conversation, agent
 * list or agent) streams in, so switching agents or pages never leaves a
 * blank pane. Used by the `loading.tsx` files and `<Suspense>` fallbacks.
 */
export function SteelAiPageSkeleton({
  variant,
}: {
  variant: SteelAiPageSkeletonVariant
}) {
  return (
    <div
      role='status'
      aria-busy='true'
      aria-label='Carregando'
      className='flex h-full min-h-0 w-full min-w-0 flex-col'
    >
      <SteelAiTopBar />
      {variant === 'welcome' ? (
        <div className='flex min-h-0 flex-1 flex-col items-center justify-center gap-6 px-3 sm:px-6'>
          <Skeleton className='h-9 w-56 max-w-full' />
          <Skeleton className='h-24 w-full max-w-2xl rounded-2xl' />
        </div>
      ) : variant === 'chat' ? (
        <div className='mx-auto w-full max-w-3xl px-4 pt-4 sm:px-6 sm:pt-6'>
          <SteelAiTranscriptSkeleton />
        </div>
      ) : (
        <div
          className='mx-auto w-full max-w-3xl space-y-3 px-4 pt-2 sm:px-6 sm:pt-4'
          aria-hidden
        >
          <Skeleton className='h-7 w-56 max-w-full' />
          {variant === 'list' ? (
            [0, 1, 2].map((key) => (
              <Skeleton key={key} className='h-16 rounded-xl' />
            ))
          ) : (
            <Skeleton className='h-40 rounded-xl' />
          )}
        </div>
      )}
    </div>
  )
}
