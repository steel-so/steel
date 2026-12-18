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
import { SteelAiModelSelector } from './steel-ai-model-selector'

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
  createdById,
  isSystem = false,
}: {
  workspaceId: string
  agentId: string
  /** The agent's stored model; null = the workspace default. */
  modelKey: string | null
  /** The agent's stored effort; null = provider default. */
  reasoningEffort?: AiReasoningEffort | null
  /** Creator of the agent; managers and (with create access) its creator may edit it. */
  createdById: string | null
  isSystem?: boolean
}) {
  const { userId } = useSteelAiWorkspace()
  const catalog = useSteelAgentCatalog(workspaceId)
  const capabilities = useSteelAiCapabilities(workspaceId)
  const update = useUpdateSteelAgent(workspaceId, agentId)
  const caps = capabilities.data
  // Same rule as the agent settings ("Cérebro"): manager, or the creator
  // with create access.
  // The system agent has no creator and is managers-only.
  const canEdit =
    (catalog.data?.canManage ?? false) ||
    (!isSystem &&
      (catalog.data?.canCreate ?? false) &&
      !!userId &&
      createdById === userId)
  if (!caps || caps.models.length === 0) return null

  function change(next: string | null, options?: { clearEffort: true }) {
    // One mutate, so a failure is always reported (a second concurrent
    // mutate would swallow the first one's onError).
    const patch: Partial<SteelAgentInput> = { modelKey: next }
    if (options?.clearEffort) patch.reasoningEffort = null
    update.mutate(patch, { onError: notify.error })
  }

  function changeEffort(next: AiReasoningEffort | null) {
    update.mutate({ reasoningEffort: next }, { onError: notify.error })
  }

  return (
    <SteelAiModelSelector
      models={caps.models}
      defaultKey={caps.modelKey}
      value={modelKey}
      onChange={change}
      effort={reasoningEffort}
      onEffortChange={changeEffort}
      readOnly={!canEdit}
      disabled={update.isPending}
      className='max-w-40 sm:max-w-56'
    />
  )
}
