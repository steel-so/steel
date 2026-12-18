import type { Metadata } from 'next'
import { Suspense } from 'react'
import { SteelAiAgentOpener } from '@/app/_components/steel-ai/steel-ai-agent-opener'
import { SteelAiPageSkeleton } from '@/app/_components/steel-ai/steel-ai-page-skeleton'
import { SteelAiWelcome } from '@/app/_components/steel-ai/steel-ai-welcome'
import {
  AGENT_CONFIG_PARAM,
  AGENT_FROM_TEMPLATE_PARAM,
} from '@/src/lib/steel-agents/config-link'

export const metadata: Metadata = {
  title: 'Steel AI | Steel',
  description: 'Converse com o Steel AI para consultar e executar tarefas.',
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>

async function OpenFromUrl({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams
  const search = new URLSearchParams()
  for (const [name, value] of Object.entries(params)) {
    const first = Array.isArray(value) ? value[0] : value
    if (first !== undefined) search.set(name, first)
  }
  const agent = search.get('agent') ?? ''
  // Keyed by the agent: `/ai?agent=a` → `/ai?agent=b` is the same route, so
  // without it the state of the first would carry over to the second.
  // A prefilled prompt or skill still lands on the welcome composer; any
  // other visit opens the agent's single conversation (ADR 0079).
  if (search.has('prompt') || search.has('skill')) {
    return <SteelAiWelcome key={agent} search={search.toString()} />
  }
  const carry = new URLSearchParams()
  for (const name of [AGENT_CONFIG_PARAM, AGENT_FROM_TEMPLATE_PARAM]) {
    const value = search.get(name)
    if (value) carry.set(name, value)
  }
  return (
    <SteelAiAgentOpener
      key={agent}
      agentId={agent || null}
      carry={carry.toString()}
    />
  )
}

export default function AiPage({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  return (
    <Suspense fallback={<SteelAiPageSkeleton variant='chat' />}>
      <OpenFromUrl searchParams={searchParams} />
    </Suspense>
  )
}
