'use client'

import { notify } from '@/lib/notify'
import {
  type SteelAgentInput,
  useSteelAgentCatalog,
  useUpdateSteelAgent,
} from '@/src/hooks/use-steel-agents'
import { useSteelAiCapabilities } from '@/src/hooks/use-steel-ai'
import type { AiReasoningEffort } from '@/src/lib/ai/models'
import { useSteelAiWorkspace } from './steel-ai-context'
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
  reasoningEffort = null,
  ownerId,
}: {
  workspaceId: string
  agentId: string
  /** The agent's stored model; null = the workspace default. */
  modelKey: string | null
  /** The agent's stored effort; null = provider default. */
  reasoningEffort?: AiReasoningEffort | null
  /** Owner of the agent; owners and managers may edit it. */
  ownerId: string | null
}) {
  const { userId } = useSteelAiWorkspace()
  const catalog = useSteelAgentCatalog(workspaceId)
  const capabilities = useSteelAiCapabilities(workspaceId)
  const update = useUpdateSteelAgent(workspaceId, agentId)
  const caps = capabilities.data
  // Same rule as the agent settings ("Cérebro"): manager or owner.
  const canEdit =
    (catalog.data?.canManage ?? false) || (!!userId && ownerId === userId)
  if (!caps || caps.models.length === 0) return null

  function change(next: string | null) {
    const patch: Partial<SteelAgentInput> = { modelKey: next }
    update.mutate(patch, { onError: notify.error })
  }

  function changeEffort(next: AiReasoningEffort | null) {
    update.mutate({ reasoningEffort: next }, { onError: notify.error })
  }

  return (
    <SteelAiModelSearchPicker
      models={caps.models}
      defaultKey={caps.modelKey}
      value={modelKey}
      onChange={change}
      effort={reasoningEffort}
      onEffortChange={changeEffort}
      disabled={!canEdit || update.isPending}
      className='max-w-40 sm:max-w-56'
    />
  )
}
