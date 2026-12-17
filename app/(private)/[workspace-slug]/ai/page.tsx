import type { Metadata } from 'next'
import { Suspense } from 'react'
import { SteelAiPageSkeleton } from '@/app/_components/steel-ai/steel-ai-page-skeleton'
import { SteelAiWelcome } from '@/app/_components/steel-ai/steel-ai-welcome'

export const metadata: Metadata = {
  title: 'Steel AI | Steel',
  description: 'Converse com o Steel AI para consultar e executar tarefas.',
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>

async function WelcomeFromUrl({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  const params = await searchParams
  const search = new URLSearchParams()
  for (const [name, value] of Object.entries(params)) {
    const first = Array.isArray(value) ? value[0] : value
    if (first !== undefined) search.set(name, first)
  }
  const agent = search.get('agent') ?? ''
  // Keyed by the agent: `/ai?agent=a` → `/ai?agent=b` is the same route, so
  // without it the draft, the files and the mode of the first chat would
  // carry over to the second (and `?agent=` would only be seen after F5).
  return <SteelAiWelcome key={agent} search={search.toString()} />
}

export default function AiPage({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  return (
    <Suspense fallback={<SteelAiPageSkeleton variant='welcome' />}>
      <WelcomeFromUrl searchParams={searchParams} />
    </Suspense>
  )
}
