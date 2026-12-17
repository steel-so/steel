'use client'

import { AiMagicIcon } from '@hugeicons-pro/core-stroke-rounded'
import type { ReactNode } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { cn } from '@/lib/utils'

/**
 * Light header of the Steel AI screens (no border; same height as the
 * context sidebar header row). On small screens the agents list (with each
 * agent's "Histórico") lives in the app's mobile navigation drawer (the
 * Steel AI ContextSidebar is mirrored there), so this bar lets the title use
 * the room. Keep `actions` compact (icon-only under `sm`).
 */
export function SteelAiTopBar({
  title,
  actions,
  avatar,
}: {
  title?: string
  actions?: ReactNode
  /** Avatar of the custom agent of the conversation, before the title. */
  avatar?: ReactNode
}) {
  return (
    <div className='flex h-12 w-full min-w-0 shrink-0 items-center gap-1 bg-primary-foreground px-3 sm:gap-2 sm:px-4'>
      <div className='flex min-w-0 flex-1 items-center gap-1.5 text-sm'>
        <SteelIcon
          icon={AiMagicIcon}
          strokeWidth={2}
          className={cn(
            'size-4 shrink-0 text-muted-foreground',
            title && 'hidden sm:block',
          )}
        />
        <span
          className={cn(
            'shrink-0',
            title
              ? 'hidden text-muted-foreground sm:inline'
              : 'font-medium text-foreground',
          )}
        >
          Steel AI
        </span>
        {title ? (
          <>
            <span
              aria-hidden
              className='hidden text-muted-foreground/60 sm:inline'
            >
              /
            </span>
            {avatar}
            <span className='truncate font-medium'>{title}</span>
          </>
        ) : null}
      </div>
      {actions ? (
        <div className='flex shrink-0 items-center gap-1'>{actions}</div>
      ) : null}
    </div>
  )
}
