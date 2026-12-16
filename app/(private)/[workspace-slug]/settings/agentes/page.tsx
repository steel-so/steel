import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

export const metadata: Metadata = {
  title: 'Agentes | Steel IA | Steel',
  description: 'Agentes personalizados e autônomos do Steel IA.',
}

/** Settings entry for the agents: they live in the Steel AI area. */
export default async function SettingsAgentsPage({
  params,
}: {
  params: Promise<{ 'workspace-slug': string }>
}) {
  const { 'workspace-slug': slug } = await params
  redirect(`/${slug}/ai/agentes`)
}
