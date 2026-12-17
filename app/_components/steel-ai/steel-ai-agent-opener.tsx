'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { useCreateSteelAiConversation } from '@/src/hooks/use-steel-ai'
import { useSteelAiWorkspace } from './steel-ai-context'
import { SteelAiNotice } from './steel-ai-notice'

/**
 * `/ai` (ADR 0079): opens the agent's single conversation, creating it when
 * it does not exist. The page passes the agent from `?agent=` (none = Steel
 * AI) and decides when the welcome composer is shown instead (a prefilled
 * `?prompt=` or `?skill=`).
 */
export function SteelAiAgentOpener({ agentId }: { agentId: string | null }) {
  const { workspaceId, slug } = useSteelAiWorkspace()
  const router = useRouter()
  const open = useCreateSteelAiConversation(workspaceId)
  const started = useRef<string | null>(null)
  const { mutate } = open

  useEffect(() => {
    const key = agentId ?? ''
    if (started.current === key) return
    started.current = key
    mutate(agentId ? { agentId } : {}, {
      onSuccess: (conversation) =>
        router.replace(`/${slug}/ai/${conversation.id}`),
    })
  }, [agentId, mutate, router, slug])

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
