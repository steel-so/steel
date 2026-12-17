import type { Metadata } from 'next'
import { SteelAiAgentOpener } from '@/app/_components/steel-ai/steel-ai-agent-opener'

export const metadata: Metadata = {
  title: 'Steel AI | Steel',
  description: 'Converse com o Steel AI para consultar e executar tarefas.',
}

export default function AiPage() {
  return <SteelAiAgentOpener />
}
