import { auditMutation } from '@/lib/axiom/audit'
import {
  crmWorkflowCanceled,
  crmWorkflowNotFound,
  crmWorkflowVersionNotFound,
} from '@/src/errors'
import { diffDefinitions } from '@/src/lib/crm-workflow/version-diff'
import { err, ok, type Result } from '@/src/lib/result'
import {
  parseCrmWorkflowDefinition,
  toCrmWorkflowVersionDTO,
} from '@/src/mappers/crm-workflow.mapper'
import {
  CrmWorkflowRepository,
  CrmWorkflowVersionRepository,
} from '@/src/repositories/crm-workflow.repository'
import type {
  CrmWorkflowDefinitionDiff,
  CrmWorkflowVersionDTO,
} from '@/src/schemas/crm-workflow.schema'
import { assertModuleMember } from './authz'

/** History of an automation: list, view, compare and restore versions. */

async function authorize(
  actorId: string,
  workspaceId: string,
  action: 'VIEW' | 'EDIT',
) {
  return assertModuleMember(actorId, workspaceId, 'CRM', {
    resource: 'workflows',
    action,
  })
}

async function loadWorkflow(workspaceId: string, workflowId: string) {
  const found = await CrmWorkflowRepository.findById(workflowId)
  if (!found.ok) return found
  if (
    !found.value ||
    found.value.workspaceId !== workspaceId ||
    found.value.deletedAt
  ) {
    return err(crmWorkflowNotFound())
  }
  return ok(found.value)
}

async function loadVersion(workflowId: string, versionId: string) {
  const found = await CrmWorkflowVersionRepository.findInWorkflow(
    workflowId,
    versionId,
  )
  if (!found.ok) return found
  if (!found.value) return err(crmWorkflowVersionNotFound())
  return ok(found.value)
}

export const CrmWorkflowVersionService = {
  async list(
    actorId: string,
    workspaceId: string,
    workflowId: string,
  ): Promise<Result<CrmWorkflowVersionDTO[]>> {
    const access = await authorize(actorId, workspaceId, 'VIEW')
    if (!access.ok) return access
    const workflow = await loadWorkflow(workspaceId, workflowId)
    if (!workflow.ok) return workflow
    const list = await CrmWorkflowVersionRepository.listByWorkflow(workflowId)
    if (!list.ok) return list
    return ok(list.value.map(toCrmWorkflowVersionDTO))
  },

  async get(
    actorId: string,
    workspaceId: string,
    workflowId: string,
    versionId: string,
  ): Promise<Result<CrmWorkflowVersionDTO>> {
    const access = await authorize(actorId, workspaceId, 'VIEW')
    if (!access.ok) return access
    const workflow = await loadWorkflow(workspaceId, workflowId)
    if (!workflow.ok) return workflow
    const version = await loadVersion(workflowId, versionId)
    if (!version.ok) return version
    return ok(toCrmWorkflowVersionDTO(version.value))
  },

  /** What changed from `fromId` to `toId` (nodes added, removed, changed). */
  async diff(
    actorId: string,
    workspaceId: string,
    workflowId: string,
    fromId: string,
    toId: string,
  ): Promise<Result<CrmWorkflowDefinitionDiff>> {
    const access = await authorize(actorId, workspaceId, 'VIEW')
    if (!access.ok) return access
    const workflow = await loadWorkflow(workspaceId, workflowId)
    if (!workflow.ok) return workflow
    const [from, to] = await Promise.all([
      loadVersion(workflowId, fromId),
      loadVersion(workflowId, toId),
    ])
    if (!from.ok) return from
    if (!to.ok) return to
    return ok(
      diffDefinitions(
        parseCrmWorkflowDefinition(from.value.definition),
        parseCrmWorkflowDefinition(to.value.definition),
      ),
    )
  },

  /**
   * Puts an old version in the draft. Nothing goes live until the draft is
   * published, which then becomes the next version number.
   */
  async restore(
    actorId: string,
    workspaceId: string,
    workflowId: string,
    versionId: string,
  ): Promise<Result<CrmWorkflowVersionDTO>> {
    const access = await authorize(actorId, workspaceId, 'EDIT')
    if (!access.ok) return access
    const workflow = await loadWorkflow(workspaceId, workflowId)
    if (!workflow.ok) return workflow
    if (workflow.value.status === 'CANCELED') return err(crmWorkflowCanceled())
    const source = await loadVersion(workflowId, versionId)
    if (!source.ok) return source

    const restored = await CrmWorkflowVersionRepository.restoreIntoDraft(
      workflowId,
      versionId,
    )
    if (!restored.ok) return restored
    if (!restored.value) return err(crmWorkflowVersionNotFound())
    await CrmWorkflowRepository.update(workflowId, { updatedById: actorId })
    auditMutation({
      entity: 'crm_workflow',
      action: 'update',
      actorId,
      targetId: workflowId,
      meta: { lifecycle: 'restore-version', fromVersion: source.value.version },
    })
    return ok(toCrmWorkflowVersionDTO(restored.value))
  },
}
