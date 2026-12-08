import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import {
  crmWorkflowCanceled,
  crmWorkflowExecutionFailed,
  crmWorkflowNotFound,
  crmWorkflowRunNotRerunnable,
} from '@/src/errors'
import { err, ok, type Result } from '@/src/lib/result'
import {
  parseCrmWorkflowDefinition,
  toCrmWorkflowRunDTO,
  triggerTypeToDto,
} from '@/src/mappers/crm-workflow.mapper'
import { CrmSettingsRepository } from '@/src/repositories/crm-settings.repository'
import {
  CrmWorkflowRepository,
  CrmWorkflowRunRepository,
  CrmWorkflowVersionRepository,
} from '@/src/repositories/crm-workflow.repository'
import { CrmWorkflowGateRepository } from '@/src/repositories/crm-workflow-gate.repository'
import type {
  CrmWorkflowRunDTO,
  ListCrmWorkflowRunsQuery,
} from '@/src/schemas/crm-workflow.schema'
import { assertModuleMember } from './authz'
import { rerunCrmWorkflow } from './crm-workflow-runner'

/** Execution history of an automation: filtered list, rerun, retention. */

const DEFAULT_RETENTION_DAYS = 90
const DAY_MS = 24 * 60 * 60 * 1000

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

export const CrmWorkflowRunService = {
  async list(
    actorId: string,
    workspaceId: string,
    workflowId: string,
    filters: Partial<ListCrmWorkflowRunsQuery> = {},
  ): Promise<Result<CrmWorkflowRunDTO[]>> {
    const access = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'workflows',
      action: 'VIEW',
    })
    if (!access.ok) return access
    const workflow = await loadWorkflow(workspaceId, workflowId)
    if (!workflow.ok) return workflow
    const list = await CrmWorkflowRunRepository.listByWorkflow(
      workflowId,
      filters,
    )
    if (!list.ok) return list
    return ok(list.value.map((run) => toCrmWorkflowRunDTO(run)))
  },

  /**
   * Reruns a FAILED run from its failed step. The steps that finished are not
   * executed again (an e-mail or a WhatsApp already sent is not sent twice).
   * Runs against the version the run executed, even if a newer one is live.
   */
  async rerun(
    actorId: string,
    workspaceId: string,
    workflowId: string,
    runId: string,
  ): Promise<Result<CrmWorkflowRunDTO>> {
    const access = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'workflows',
      action: 'EDIT',
    })
    if (!access.ok) return access
    const workflow = await loadWorkflow(workspaceId, workflowId)
    if (!workflow.ok) return workflow
    if (workflow.value.status === 'CANCELED') return err(crmWorkflowCanceled())

    const found = await CrmWorkflowRunRepository.findById(runId)
    if (!found.ok) return found
    if (!found.value || found.value.workflowId !== workflowId) {
      return err(crmWorkflowNotFound())
    }
    const run = found.value
    if (run.status !== 'FAILED') {
      return err(
        crmWorkflowRunNotRerunnable(
          'Só uma execução que falhou pode ser reexecutada',
        ),
      )
    }
    const version = await CrmWorkflowVersionRepository.findById(run.versionId)
    if (!version.ok) return version
    if (!version.value) {
      return err(
        crmWorkflowRunNotRerunnable('A versão desta execução não existe mais'),
      )
    }
    const steps = await CrmWorkflowGateRepository.listSteps(run.id)
    if (!steps.ok) return steps

    const bumped = await CrmWorkflowRunRepository.bumpRerun(run.id)
    if (!bumped.ok) return bumped

    try {
      await rerunCrmWorkflow(
        {
          runId: run.id,
          workspaceId,
          actingUserId: actorId,
          definition: parseCrmWorkflowDefinition(version.value.definition),
          triggerType: triggerTypeToDto(run.triggerType),
          triggerPayload: run.triggerPayload,
        },
        steps.value,
      )
    } catch (cause) {
      return err(
        crmWorkflowExecutionFailed('Falha ao reexecutar o workflow', {
          message: cause instanceof Error ? cause.message : String(cause),
        }),
      )
    }
    auditMutation({
      entity: 'crm_workflow',
      action: 'update',
      actorId,
      targetId: workflowId,
      meta: { lifecycle: 'rerun', runId },
    })
    const reloaded = await CrmWorkflowRunRepository.findById(run.id)
    if (!reloaded.ok) return reloaded
    if (!reloaded.value) return err(crmWorkflowNotFound())
    return ok(toCrmWorkflowRunDTO(reloaded.value))
  },

  /**
   * Retention job: deletes the finished runs older than each workspace's
   * `workflowRunRetentionDays` (default 90). Open runs are never touched.
   */
  async cleanup(
    now: Date = new Date(),
  ): Promise<Result<{ workspaces: number; deleted: number }>> {
    const workspaces = await CrmWorkflowRunRepository.listWorkspacesWithRuns()
    if (!workspaces.ok) return workspaces
    let deleted = 0
    for (const workspaceId of workspaces.value) {
      const settings = await CrmSettingsRepository.findByWorkspace(workspaceId)
      const days = settings.ok
        ? (settings.value?.workflowRunRetentionDays ?? DEFAULT_RETENTION_DAYS)
        : DEFAULT_RETENTION_DAYS
      const result = await CrmWorkflowRunRepository.deleteFinishedBefore(
        workspaceId,
        new Date(now.getTime() - days * DAY_MS),
      )
      if (!result.ok) {
        logger.warn('crm_workflow.cleanup_failed', {
          workspaceId,
          code: result.error.code,
        })
        continue
      }
      deleted += result.value
    }
    return ok({ workspaces: workspaces.value.length, deleted })
  },
}
