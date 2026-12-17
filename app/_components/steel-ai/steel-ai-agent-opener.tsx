'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { useCreateSteelAiConversation } from '@/src/hooks/use-steel-ai'
import { useSteelAiWorkspace } from './steel-ai-context'
import { SteelAiNotice } from './steel-ai-notice'
import { SteelAiWelcome } from './steel-ai-welcome'

/**
 * `/ai` (ADR 0079): opens the agent's single conversation, creating it when
 * it does not exist (the agent comes from `?agent=`, none = Steel AI). A
 * `?prompt=` or `?skill=` prefill still lands on the welcome composer.
 */
export function SteelAiAgentOpener() {
  const search = useSearchParams()
  if (search.has('prompt') || search.has('skill')) return <SteelAiWelcome />
  return <OpenAgentConversation agentId={search.get('agent')} />
}

function OpenAgentConversation({ agentId }: { agentId: string | null }) {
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
