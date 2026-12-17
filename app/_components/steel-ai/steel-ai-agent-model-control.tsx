'use client'

import { notify } from '@/lib/notify'
import {
  type SteelAgentInput,
  useUpdateSteelAgent,
} from '@/src/hooks/use-steel-agents'
import { useSteelAiCapabilities } from '@/src/hooks/use-steel-ai'
import { SteelAiModelSearchPicker } from './steel-ai-model-search-picker'

/**
 * Model of the agent of the conversation, at the top of its chat. The model
 * belongs to the agent (not to the message): changing it saves the agent, and
 * the server still checks the permission and that the workspace may use it.
 */
export function SteelAiAgentModelControl({
  workspaceId,
  agentId,
  modelKey,
}: {
  workspaceId: string
  agentId: string
  /** The agent's stored model; null = the workspace default. */
  modelKey: string | null
}) {
  const capabilities = useSteelAiCapabilities(workspaceId)
  const update = useUpdateSteelAgent(workspaceId, agentId)
  const caps = capabilities.data
  if (!caps || caps.models.length === 0) return null

  function change(next: string | null) {
    const patch: Partial<SteelAgentInput> = { modelKey: next }
    update.mutate(patch, { onError: notify.error })
  }

  return (
    <SteelAiModelSearchPicker
      models={caps.models}
      defaultKey={caps.modelKey}
      value={modelKey}
      onChange={change}
      disabled={update.isPending}
      className='max-w-40 sm:max-w-56'
    />
  )
}
