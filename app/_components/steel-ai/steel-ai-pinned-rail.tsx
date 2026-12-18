'use client'

import {
  ArrowLeftDoubleIcon,
  ArrowRightDoubleIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { useState } from 'react'
import { SteelAgentAvatarView } from '@/app/_components/steel-agents/steel-agent-avatar-view'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type SteelAiPinnedRailItem = {
  agentId: string
  name: string
  href: string
  avatarConfig: Record<string, unknown> | null
  /** Unread assistant messages (ADR 0082). Absent or 0 = none shown. */
  unreadCount?: number
}

export const STEEL_AI_UNREAD_CAP = 99

/** "3", or "99+" past the cap. */
export function formatUnread(count: number): string {
  return count > STEEL_AI_UNREAD_CAP ? `${STEEL_AI_UNREAD_CAP}+` : String(count)
}

/**
 * Fixed rail on the right with the pinned agents (ADR 0082). Collapsed by
 * default (avatars and unread badges); expanded shows the names. Hidden below
 * `md` (the pinned agents are the first section of the mobile sidebar panel)
 * and not drawn at all when nothing is pinned.
 */
export function SteelAiPinnedRail({
  items,
  activeAgentId,
  defaultExpanded = false,
  onNavigate,
}: {
  items: SteelAiPinnedRailItem[]
  activeAgentId: string | null
  defaultExpanded?: boolean
  onNavigate?: (agentId: string) => void
}) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  if (items.length === 0) return null

  return (
    <aside
      aria-label='Agentes fixados'
      className={cn(
        'hidden h-full shrink-0 flex-col gap-1 border-l bg-background p-2 md:flex',
        expanded ? 'w-60' : 'w-14',
      )}
    >
      <Button
        variant='ghost'
        size='icon-xs'
        aria-expanded={expanded}
        aria-label={expanded ? 'Recolher fixados' : 'Expandir fixados'}
        onClick={() => setExpanded((value) => !value)}
        className={cn('shrink-0', expanded ? 'self-end' : 'self-center')}
      >
        <SteelIcon
          icon={expanded ? ArrowRightDoubleIcon : ArrowLeftDoubleIcon}
          strokeWidth={2}
        />
      </Button>
      <ul className='flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto'>
        {items.map((item) => {
          const unread = item.unreadCount ?? 0
          const active = item.agentId === activeAgentId
          return (
            <li key={item.agentId}>
              <Link
                href={item.href}
                onClick={() => onNavigate?.(item.agentId)}
                aria-current={active ? 'true' : undefined}
                aria-label={
                  unread > 0
                    ? `${item.name}, ${formatUnread(unread)} não lidas`
                    : item.name
                }
                title={item.name}
                className={cn(
                  'relative flex min-w-0 items-center gap-2 rounded-md p-2 text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50',
                  active && 'bg-secondary',
                  !expanded && 'justify-center',
                )}
              >
                <span aria-hidden className='flex shrink-0 items-center'>
                  <SteelAgentAvatarView
                    agentId={item.agentId}
                    avatarConfig={item.avatarConfig}
                    size={24}
                  />
                </span>
                {expanded ? (
                  <span className='min-w-0 flex-1 truncate'>{item.name}</span>
                ) : null}
                {unread > 0 ? (
                  <span
                    aria-hidden
                    data-testid='unread-badge'
                    className={cn(
                      'flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 font-medium text-[10px] text-primary-foreground tabular-nums',
                      !expanded && '-translate-y-1 absolute top-1 right-1',
                    )}
                  >
                    {formatUnread(unread)}
                  </span>
                ) : null}
              </Link>
            </li>
          )
        })}
      </ul>
    </aside>
  )
}
