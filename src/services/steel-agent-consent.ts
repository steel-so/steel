import { err, ok, type Result } from '@/src/lib/result'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import {
  SteelAgentRepository,
  type SteelAgentWithRelations,
} from '@/src/repositories/steel-agent.repository'
import { isPrivilegedRole } from './authz'
import { notifyAgentOwnerConsent } from './steel-agent-notifications'

/**
 * An agent acts with the permissions of its owner, so the owner has to accept
 * it, and again when someone who could not do the same alone changes what the
 * agent does (ADR 0094). Until then the agent does not run.
 */

/** The owner, or an OWNER/ADMIN: their edits lend nobody else's permissions. */
async function isTrustedEditor(
  workspaceId: string,
  editorId: string | null,
  ownerId: string | null,
): Promise<Result<boolean>> {
  if (!editorId) return ok(false)
  if (editorId === ownerId) return ok(true)
  const membership = await MembershipRepository.findByUserAndWorkspace(
    editorId,
    workspaceId,
  )
  if (!membership.ok) return membership
  return ok(
    membership.value !== null && isPrivilegedRole(membership.value.role),
  )
}

/**
 * Called before content written by `editorId` starts running: withdraws the
 * acceptance (and tells the owner) unless the editor is trusted.
 */
export async function requireConsentForEdit(
  agent: Pick<
    SteelAgentWithRelations,
    'id' | 'workspaceId' | 'name' | 'ownerId'
  >,
  editorId: string | null,
): Promise<Result<true>> {
  const trusted = await isTrustedEditor(
    agent.workspaceId,
    editorId,
    agent.ownerId,
  )
  if (!trusted.ok) return err(trusted.error)
  if (trusted.value) return ok(true)
  const withdrawn = await SteelAgentRepository.withdrawOwnerConsent(agent.id)
  if (!withdrawn.ok) return withdrawn
  if (withdrawn.value) {
    await notifyAgentOwnerConsent({
      workspaceId: agent.workspaceId,
      agentId: agent.id,
      agentName: agent.name,
      ownerId: agent.ownerId,
      changed: true,
    })
  }
  return ok(true)
}
