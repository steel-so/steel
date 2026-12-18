import type { Metadata } from 'next'
import { SteelAiChat } from '@/app/_components/steel-ai/steel-ai-chat'
import {
  AGENT_CONFIG_PARAM,
  AGENT_FROM_TEMPLATE_PARAM,
} from '@/src/lib/steel-agents/config-link'

export const metadata: Metadata = {
  title: 'Conversa | Steel AI | Steel',
  description: 'Conversa com o Steel AI.',
}

export default async function AiChatPage({
  params,
  searchParams,
}: {
  params: Promise<{ 'chat-id': string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { 'chat-id': chatId } = await params
  const search = await searchParams
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value
  const config = first(search[AGENT_CONFIG_PARAM])
  const panel = {
    open: Boolean(config),
    tab: config && config !== '1' ? config : undefined,
    fromTemplate: first(search[AGENT_FROM_TEMPLATE_PARAM]) === 'template',
  }
  // Keyed so switching conversations resets the stream and the handoff.
  return <SteelAiChat key={chatId} conversationId={chatId} config={panel} />
}
