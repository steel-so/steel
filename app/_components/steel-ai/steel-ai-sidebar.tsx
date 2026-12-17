'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { useSteelAiConversation } from '@/src/hooks/use-steel-ai'
import { SteelAiAgentsNav } from './steel-ai-agents-nav'
import { useSteelAiWorkspace } from './steel-ai-context'

const RESERVED_AI_SEGMENTS = new Set(['agentes'])

/**
 * `/acme/ai/<id>` → "<id>" (null on the agent-opening screen and on the
 * agents pages, whose segments are routes, not conversation ids).
 */
export function conversationIdFromPath(pathname: string): string | null {
  const match = /\/ai\/([^/?#]+)\/?$/.exec(pathname)
  if (!match) return null
  const id = decodeURIComponent(match[1])
  return RESERVED_AI_SEGMENTS.has(id) ? null : id
}

/**
 * Body of the Steel AI context sidebar (ADR 0079): one row per agent, the
 * Steel AI system agent included. No "Recentes" and no "Novo chat": each
 * agent has a single conversation, and older ones live under the agent's
 * "Histórico". The agent in focus comes from `?agent=` or from the open
 * conversation.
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

  return <SteelAiAgentsNav agentId={agentId} onNavigate={onNavigate} />
}
