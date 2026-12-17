import type { Metadata } from 'next'
import { Suspense } from 'react'
import { SteelAiAgentOpener } from '@/app/_components/steel-ai/steel-ai-agent-opener'
import { SteelAiPageSkeleton } from '@/app/_components/steel-ai/steel-ai-page-skeleton'
import { SteelAiWelcome } from '@/app/_components/steel-ai/steel-ai-welcome'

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
  return <SteelAiAgentOpener key={agent} agentId={agent || null} />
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
