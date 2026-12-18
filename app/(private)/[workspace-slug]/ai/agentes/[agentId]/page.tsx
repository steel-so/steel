import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { agentConfigHref } from '@/src/lib/steel-agents/config-link'

export const metadata: Metadata = {
  title: 'Agente | Steel AI | Steel',
  description: 'Configuração do agente, no painel lateral do chat.',
}

/**
 * The agent has no settings page: it is configured in the side panel of its
 * chat. Old links (and `?tab=` / `?from=template`) land there.
 */
export default async function SteelAgentPage({
  params,
  searchParams,
}: {
  params: Promise<{ 'workspace-slug': string; agentId: string }>
  searchParams: Promise<{ from?: string | string[]; tab?: string | string[] }>
}) {
  const { 'workspace-slug': slug, agentId } = await params
  const { from, tab } = await searchParams
  redirect(
    agentConfigHref(slug, agentId, {
      tab: typeof tab === 'string' ? tab : undefined,
      fromTemplate: from === 'template',
    }),
  )
}
