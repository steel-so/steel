'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { useSteelAiConversation } from '@/src/hooks/use-steel-ai'
import { SteelAiAgentsNav } from './steel-ai-agents-nav'
import { useSteelAiWorkspace } from './steel-ai-context'
import { SteelAiHistory } from './steel-ai-history'

const RESERVED_AI_SEGMENTS = new Set(['agentes'])

/**
 * `/acme/ai/<id>` → "<id>" (null on the new-chat screen and on the agents
 * pages, whose segments are routes, not conversation ids).
 */
export function conversationIdFromPath(pathname: string): string | null {
  const match = /\/ai\/([^/?#]+)\/?$/.exec(pathname)
  if (!match) return null
  const id = decodeURIComponent(match[1])
  return RESERVED_AI_SEGMENTS.has(id) ? null : id
}

/**
 * Body of the Steel AI context sidebar: who to talk to (Steel IA or a
 * custom agent) and the history of that choice. The agent comes from
 * `?agent=` on the new-chat screen, or from the open conversation.
 */
export function SteelAiSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { workspaceId } = useSteelAiWorkspace()
  const pathname = usePathname()
  const search = useSearchParams()
  const conversationId = conversationIdFromPath(pathname)
  const conversation = useSteelAiConversation(workspaceId, conversationId ?? '')
  const agentId = conversationId
    ? (conversation.data?.agentId ?? null)
    : (search.get('agent') ?? null)

  return (
    <div className='flex flex-col gap-4'>
      <SteelAiAgentsNav agentId={agentId} onNavigate={onNavigate} />
      <SteelAiHistory
        key={agentId ?? 'default'}
        agentId={agentId}
        onNavigate={onNavigate}
      />
    </div>
  )
}
