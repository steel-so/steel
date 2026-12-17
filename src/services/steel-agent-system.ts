import { steelAgentNotFound } from '@/src/errors/app-error'
import { err, ok, type Result } from '@/src/lib/result'
import {
  STEEL_AI_SYSTEM_AGENT,
  STEEL_AI_SYSTEM_KEY,
} from '@/src/lib/steel-agents/system-agent'
import {
  SteelAgentRepository,
  type SteelAgentWithRelations,
} from '@/src/repositories/steel-agent.repository'

/**
 * The "Steel AI" system agent of a workspace (ADR 0079), created on first
 * use. Idempotent and safe under concurrency: the unique (workspace, key)
 * index lets only one insert win and the loser re-reads the winner's row.
 * Never throws.
 */
export async function ensureSystemAgent(
  workspaceId: string,
): Promise<Result<SteelAgentWithRelations>> {
  const found = await SteelAgentRepository.findSystem(
    workspaceId,
    STEEL_AI_SYSTEM_KEY,
  )
  if (!found.ok) return found
  if (found.value) return ok(found.value)

  const created = await SteelAgentRepository.createSystem({
    workspaceId,
    systemKey: STEEL_AI_SYSTEM_KEY,
    ...STEEL_AI_SYSTEM_AGENT,
  })
  if (!created.ok) return created

  const reread = await SteelAgentRepository.findSystem(
    workspaceId,
    STEEL_AI_SYSTEM_KEY,
  )
  if (!reread.ok) return reread
  return reread.value ? ok(reread.value) : err(steelAgentNotFound())
}
