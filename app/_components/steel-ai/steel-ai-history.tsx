'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { useSteelAiConversations } from '@/src/hooks/use-steel-ai'
import { useSteelAiWorkspace } from './steel-ai-context'

export const STEEL_AI_UNTITLED = 'Nova conversa'

// Fixed zone: server (UTC) and browser must print the same day, otherwise
// React reports a hydration mismatch (#418) on a full page load.
function formatUpdatedAt(value: string): string {
  return new Date(value).toLocaleDateString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
  })
}

/**
 * Read-only history of an agent (ADR 0079): the older conversations that
 * were archived when the agent moved to one conversation per person. They
 * can be read but not continued, renamed or deleted here.
 */
export function SteelAiHistory({
  agentId,
  onNavigate,
}: {
  agentId: string
  onNavigate?: () => void
}) {
  const { workspaceId, slug } = useSteelAiWorkspace()
  const pathname = usePathname()
  const conversations = useSteelAiConversations(workspaceId, '', agentId, true)
  const list = conversations.data ?? []

  if (conversations.isLoading) {
    return (
      <div className='space-y-1.5' aria-hidden>
        {[0, 1, 2].map((key) => (
          <Skeleton key={key} className='h-7 rounded-md' />
        ))}
      </div>
    )
  }
  if (conversations.isError) {
    return (
      <p className='text-destructive text-xs'>
        Não foi possível carregar o histórico.
      </p>
    )
  }
  if (list.length === 0) {
    return (
      <p className='text-muted-foreground text-xs'>
        Nenhuma conversa antiga com este agente.
      </p>
    )
  }
  return (
    <ul aria-label='Histórico' className='space-y-0.5'>
      {list.map((conversation) => {
        const href = `/${slug}/ai/${conversation.id}`
        const active = pathname === href
        const label = conversation.title || STEEL_AI_UNTITLED
        return (
          <li
            key={conversation.id}
            className={cn(
              'rounded-md transition-colors hover:bg-muted',
              active && 'bg-secondary',
            )}
          >
            <Link
              href={href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              title={label}
              className='flex min-w-0 items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50'
            >
              <span className='truncate'>{label}</span>
              <span className='shrink-0 text-muted-foreground text-xs tabular-nums'>
                {formatUpdatedAt(conversation.updatedAt)}
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
