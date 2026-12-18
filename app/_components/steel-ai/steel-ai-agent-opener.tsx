'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { useCreateSteelAiConversation } from '@/src/hooks/use-steel-ai'
import { useSteelAiWorkspace } from './steel-ai-context'
import { SteelAiNotice } from './steel-ai-notice'
import {
  clearSteelAiAgentRequest,
  isSteelAiAgentCurrent,
  requestSteelAiAgent,
} from './steel-ai-open-intent'

/**
 * `/ai` (ADR 0079): opens the agent's single conversation, creating it when
 * it does not exist. The page passes the agent from `?agent=` (none = Steel
 * AI) and decides when the welcome composer is shown instead (a prefilled
 * `?prompt=` or `?skill=`).
 */
export function SteelAiAgentOpener({
  agentId,
  carry = '',
}: {
  agentId: string | null
  /** Query kept on the conversation URL (e.g. `config=1` opens the panel). */
  carry?: string
}) {
  const { workspaceId, slug } = useSteelAiWorkspace()
  const router = useRouter()
  const open = useCreateSteelAiConversation(workspaceId)
  const started = useRef<string | null>(null)
  const { mutate } = open

  useEffect(() => {
    const key = agentId ?? ''
    if (started.current === key) return
    started.current = key
    // A mounted opener is the latest request, even when it came from a
    // plain URL visit instead of a sidebar click.
    requestSteelAiAgent(agentId)
    mutate(agentId ? { agentId } : {}, {
      onSuccess: (conversation) => {
        // A late answer for an agent that is no longer the one asked for
        // must not hijack the navigation of the newer click.
        if (!isSteelAiAgentCurrent(agentId)) return
        clearSteelAiAgentRequest(agentId)
        router.replace(
          `/${slug}/ai/${conversation.id}${carry ? `?${carry}` : ''}`,
        )
      },
    })
  }, [agentId, carry, mutate, router, slug])

  if (open.isError) {
    return (
      <div className='flex min-w-0 flex-1 items-center justify-center p-6'>
        <SteelAiNotice>
          {open.error.message || 'Não foi possível abrir a conversa.'}
        </SteelAiNotice>
      </div>
    )
  }
  return (
    <div className='flex min-w-0 flex-1 flex-col gap-3 p-6' aria-busy>
      <Skeleton className='h-6 w-48 rounded-md' />
      <Skeleton className='h-24 rounded-md' />
    </div>
  )
}
