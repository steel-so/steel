import {
  CRM_WORKFLOW_TRIGGER_REGISTRY,
  type CrmWorkflowTriggerEntry,
} from '@/src/lib/crm-workflow/triggers'
import { ok, type Result } from '@/src/lib/result'
import { assertModuleMember } from './authz'

export const CrmWorkflowTriggerCatalogService = {
  async list(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<readonly CrmWorkflowTriggerEntry[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'workflows',
      action: 'VIEW',
    })
    if (!membership.ok) return membership
    return ok(CRM_WORKFLOW_TRIGGER_REGISTRY)
  },
}
