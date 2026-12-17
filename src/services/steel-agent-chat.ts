import {
  steelAgentChatUnavailable,
  steelAgentsPaused,
} from '@/src/errors/app-error'
import { err, ok, type Result } from '@/src/lib/result'
import { agentAcceptsChat } from '@/src/lib/steel-agents/chat'
import {
  SteelAgentRepository,
  type SteelAgentWithRelations,
} from '@/src/repositories/steel-agent.repository'
import { SteelAgentPolicyRepository } from '@/src/repositories/steel-agent-governance.repository'

/**
 * The agent a conversation is held with, only if it may talk right now:
 * same workspace, chat enabled in its mode and the workspace emergency
 * stop (governance kill switch) off. The agent's `enabled` switch only
 * governs autonomous runs (runner/dispatcher), never the chat. Never throws.
 */
export async function resolveChatAgent(
  workspaceId: string,
  agentId: string,
): Promise<Result<SteelAgentWithRelations>> {
  const agent = await SteelAgentRepository.findById(agentId, workspaceId)
  if (!agent.ok) return agent
  if (!agentAcceptsChat(agent.value.mode)) {
    return err(steelAgentChatUnavailable())
  }
  const policy = await SteelAgentPolicyRepository.find(workspaceId)
  if (!policy.ok) return policy
  if (policy.value?.killedAt) return err(steelAgentsPaused())
  return ok(agent.value)
}
