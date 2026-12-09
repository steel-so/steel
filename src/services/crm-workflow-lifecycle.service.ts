import { randomBytes } from 'node:crypto'
import type { CrmWorkflow } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import {
  crmWorkflowCanceled,
  crmWorkflowInvalidDefinition,
  crmWorkflowInvalidTransition,
  crmWorkflowNotFound,
  crmWorkflowVersionNotDraft,
} from '@/src/errors'
import {
  blockingIssues,
  validateWorkflowDefinition,
} from '@/src/lib/crm-workflow/validation'
import { err, ok, type Result } from '@/src/lib/result'
import {
  parseCrmWorkflowDefinition,
  toCrmWorkflowDTO,
} from '@/src/mappers/crm-workflow.mapper'
import {
  CrmWorkflowRepository,
  CrmWorkflowRunRepository,
  CrmWorkflowVersionRepository,
} from '@/src/repositories/crm-workflow.repository'
import type {
  ActivateCrmWorkflowDTO,
  ArchiveCrmWorkflowDTO,
  CancelCrmWorkflowDTO,
  CrmWorkflowDefinition,
  CrmWorkflowDTO,
  DuplicateCrmWorkflowDTO,
  PauseCrmWorkflowDTO,
} from '@/src/schemas/crm-workflow.schema'
import { assertModuleMember } from './authz'
import { recordCrmActivity } from './crm-activity-recorder'
import {
  resumeCrmWorkflowAfterDelay,
  resumeCrmWorkflowHeld,
} from './crm-workflow-runner'

/**
 * Status changes of an automation: activate (publishes the draft), pause,
 * resume, cancel, duplicate and archive. Only OWNER/ADMIN or a profile with the
 * `workflow-status` permission may change the status; every change is audited.
 */

const HELD_RESUME_LIMIT = 200

async function authorizeStatus(actorId: string, workspaceId: string) {
  return assertModuleMember(actorId, workspaceId, 'CRM', {
    resource: 'workflow-status',
    action: 'EDIT',
  })
}

async function load(
  workspaceId: string,
  id: string,
): Promise<Result<CrmWorkflow>> {
  const found = await CrmWorkflowRepository.findById(id)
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

function audit(
  actorId: string,
  workflowId: string,
  action: string,
  meta: Record<string, unknown>,
) {
  auditMutation({
    entity: 'crm_workflow',
    action: 'update',
    actorId,
    targetId: workflowId,
    meta: { lifecycle: action, ...meta },
  })
}

function recordLifecycle(
  actorId: string,
  workspaceId: string,
  workflow: { id: string; name: string },
  event: 'activated' | 'deactivated',
) {
  void recordCrmActivity({
    workspaceId,
    actorUserId: actorId,
    entity: 'workflow',
    event,
    record: workflow,
  })
}

/** A copy gets its own webhook token: two automations never share one. */
function withFreshWebhookToken(
  def: CrmWorkflowDefinition,
): CrmWorkflowDefinition {
  const data = def.trigger.data
  if (data?.type !== 'webhook') return def
  return {
    ...def,
    trigger: {
      ...def.trigger,
      data: { ...data, token: randomBytes(16).toString('hex') },
    },
  }
}

async function resumeHeldRuns(workflowId: string): Promise<number> {
  const held = await CrmWorkflowRunRepository.listHeld(workflowId)
  if (!held.ok) return 0
  let resumed = 0
  for (const run of held.value.slice(0, HELD_RESUME_LIMIT)) {
    try {
      const outcome = run.waitingStepId
        ? await resumeCrmWorkflowAfterDelay({
            runId: run.id,
            stepId: run.waitingStepId,
          })
        : await resumeCrmWorkflowHeld(run.id)
      if (outcome === 'resumed' || outcome === 'rescheduled') resumed++
    } catch (cause) {
      logger.error('crm_workflow.resume_held_failed', {
        runId: run.id,
        cause: cause instanceof Error ? cause.message : String(cause),
      })
    }
  }
  return resumed
}

export const CrmWorkflowLifecycleService = {
  /**
   * Publishes the draft: the first activation, a resume after a pause with
   * edits, or the explicit publication of the next version of an active
   * automation. Writes the version snapshot (with the change note).
   */
  async activate(
    actorId: string,
    workspaceId: string,
    workflowId: string,
    dto: ActivateCrmWorkflowDTO = {},
  ): Promise<Result<CrmWorkflowDTO>> {
    const access = await authorizeStatus(actorId, workspaceId)
    if (!access.ok) return access
    const workflow = await load(workspaceId, workflowId)
    if (!workflow.ok) return workflow
    if (workflow.value.status === 'CANCELED') return err(crmWorkflowCanceled())

    const draft = await CrmWorkflowVersionRepository.findDraft(workflowId)
    if (!draft.ok) return draft
    if (!draft.value) return err(crmWorkflowVersionNotDraft())

    const definition = parseCrmWorkflowDefinition(draft.value.definition)
    if (!definition.trigger.data) {
      return err(
        crmWorkflowInvalidDefinition('Configure o gatilho antes de ativar'),
      )
    }
    const blocking = blockingIssues(validateWorkflowDefinition(definition))
    if (blocking.length > 0) {
      return err(
        crmWorkflowInvalidDefinition(
          blocking[0].message,
          blocking.map((issue) => ({
            nodeId: issue.nodeId,
            message: issue.message,
          })),
        ),
      )
    }

    const wasPaused = workflow.value.status === 'PAUSED'
    const activated = await CrmWorkflowVersionRepository.activateDraft(
      workflowId,
      draft.value.id,
      {
        actorId,
        changeNote: dto.changeNote ?? null,
        settings: {
          name: workflow.value.name,
          description: workflow.value.description,
        },
      },
    )
    if (!activated.ok) return activated
    if (wasPaused) await resumeHeldRuns(workflowId)

    const reloaded = await CrmWorkflowRepository.findById(workflowId)
    if (!reloaded.ok) return reloaded
    if (!reloaded.value) return err(crmWorkflowNotFound())
    audit(actorId, workflowId, 'activate', {
      status: 'ACTIVE',
      version: activated.value.activated?.version,
      changeNote: dto.changeNote ?? null,
    })
    recordLifecycle(actorId, workspaceId, reloaded.value, 'activated')
    return ok(toCrmWorkflowDTO(reloaded.value))
  },

  /** Stops new runs. In-flight runs either keep going (KEEP) or wait (HOLD). */
  async pause(
    actorId: string,
    workspaceId: string,
    workflowId: string,
    dto: PauseCrmWorkflowDTO = { inFlight: 'KEEP' },
  ): Promise<Result<CrmWorkflowDTO>> {
    const access = await authorizeStatus(actorId, workspaceId)
    if (!access.ok) return access
    const workflow = await load(workspaceId, workflowId)
    if (!workflow.ok) return workflow
    if (workflow.value.status === 'CANCELED') return err(crmWorkflowCanceled())
    if (workflow.value.status !== 'ACTIVE') {
      return err(
        crmWorkflowInvalidTransition('Só uma automação ativa pode ser pausada'),
      )
    }
    const updated = await CrmWorkflowRepository.update(workflowId, {
      updatedById: actorId,
      status: 'PAUSED',
      pausedAt: new Date(),
      inFlightPolicy: dto.inFlight,
    })
    if (!updated.ok) return updated
    audit(actorId, workflowId, 'pause', {
      status: 'PAUSED',
      inFlight: dto.inFlight,
    })
    recordLifecycle(actorId, workspaceId, updated.value, 'deactivated')
    return ok(toCrmWorkflowDTO(updated.value))
  },

  /** Back to ACTIVE; the runs a pause held pick up where they stopped. */
  async resume(
    actorId: string,
    workspaceId: string,
    workflowId: string,
  ): Promise<Result<CrmWorkflowDTO>> {
    const access = await authorizeStatus(actorId, workspaceId)
    if (!access.ok) return access
    const workflow = await load(workspaceId, workflowId)
    if (!workflow.ok) return workflow
    if (workflow.value.status === 'CANCELED') return err(crmWorkflowCanceled())
    if (workflow.value.status !== 'PAUSED' || !workflow.value.activeVersionId) {
      return err(
        crmWorkflowInvalidTransition(
          'Só uma automação pausada pode ser retomada',
        ),
      )
    }
    const updated = await CrmWorkflowRepository.update(workflowId, {
      updatedById: actorId,
      status: 'ACTIVE',
      pausedAt: null,
      inFlightPolicy: 'KEEP',
    })
    if (!updated.ok) return updated
    const resumed = await resumeHeldRuns(workflowId)
    audit(actorId, workflowId, 'resume', {
      status: 'ACTIVE',
      resumedRuns: resumed,
    })
    recordLifecycle(actorId, workspaceId, updated.value, 'activated')
    return ok(toCrmWorkflowDTO(updated.value))
  },

  /** Irreversible: cancels every pending, running or waiting run; history stays. */
  async cancel(
    actorId: string,
    workspaceId: string,
    workflowId: string,
    dto: CancelCrmWorkflowDTO = {},
  ): Promise<Result<CrmWorkflowDTO & { canceledRuns: number }>> {
    const access = await authorizeStatus(actorId, workspaceId)
    if (!access.ok) return access
    const workflow = await load(workspaceId, workflowId)
    if (!workflow.ok) return workflow
    if (workflow.value.status === 'CANCELED') return err(crmWorkflowCanceled())

    const updated = await CrmWorkflowRepository.update(workflowId, {
      updatedById: actorId,
      status: 'CANCELED',
      canceledAt: new Date(),
      canceledById: actorId,
    })
    if (!updated.ok) return updated
    const canceled = await CrmWorkflowRunRepository.cancelOpenRuns(
      workflowId,
      dto.reason?.trim() || 'Automação cancelada',
    )
    const canceledRuns = canceled.ok ? canceled.value : 0
    audit(actorId, workflowId, 'cancel', {
      status: 'CANCELED',
      reason: dto.reason ?? null,
      canceledRuns,
    })
    recordLifecycle(actorId, workspaceId, updated.value, 'deactivated')
    return ok({ ...toCrmWorkflowDTO(updated.value), canceledRuns })
  },

  /** Copy "<name> (cópia)": a new DRAFT, inactive, with no runs. */
  async duplicate(
    actorId: string,
    workspaceId: string,
    workflowId: string,
    dto: DuplicateCrmWorkflowDTO = {},
  ): Promise<Result<CrmWorkflowDTO>> {
    const access = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'workflows',
      action: 'CREATE',
    })
    if (!access.ok) return access
    const workflow = await load(workspaceId, workflowId)
    if (!workflow.ok) return workflow

    const draft = await CrmWorkflowVersionRepository.findDraft(workflowId)
    if (!draft.ok) return draft
    let source = draft.value
    if (!source) {
      const active = await CrmWorkflowVersionRepository.findActive(workflowId)
      if (!active.ok) return active
      source = active.value
    }
    if (!source) return err(crmWorkflowVersionNotDraft())

    const created = await CrmWorkflowRepository.duplicate({
      source: workflow.value,
      name: (dto.name ?? `${workflow.value.name} (cópia)`).slice(0, 200),
      createdById: actorId,
      definition: withFreshWebhookToken(
        parseCrmWorkflowDefinition(source.definition),
      ),
    })
    if (!created.ok) return created
    auditMutation({
      entity: 'crm_workflow',
      action: 'create',
      actorId,
      targetId: created.value.id,
      meta: { lifecycle: 'duplicate', from: workflowId },
    })
    return ok(toCrmWorkflowDTO(created.value))
  },

  /** Soft archive: leaves the list, history is kept, a running one is paused. */
  async archive(
    actorId: string,
    workspaceId: string,
    workflowId: string,
    dto: ArchiveCrmWorkflowDTO,
  ): Promise<Result<CrmWorkflowDTO>> {
    const access = await authorizeStatus(actorId, workspaceId)
    if (!access.ok) return access
    const workflow = await load(workspaceId, workflowId)
    if (!workflow.ok) return workflow

    const updated = await CrmWorkflowRepository.update(workflowId, {
      updatedById: actorId,
      archivedAt: dto.archived ? new Date() : null,
      ...(dto.archived && workflow.value.status === 'ACTIVE'
        ? {
            status: 'PAUSED' as const,
            pausedAt: new Date(),
            inFlightPolicy: 'KEEP' as const,
          }
        : {}),
    })
    if (!updated.ok) return updated
    audit(actorId, workflowId, dto.archived ? 'archive' : 'unarchive', {
      status: updated.value.status,
    })
    return ok(toCrmWorkflowDTO(updated.value))
  },
}
