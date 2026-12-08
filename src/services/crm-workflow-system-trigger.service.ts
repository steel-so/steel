import { logger } from '@/lib/axiom/logger'
import {
  type CrmWorkflowSystemTriggerType,
  type CrmWorkflowTriggerPayload,
  isSystemTriggerType,
  matchesSystemTrigger,
  type SystemTriggerData,
  triggerDedupeKey,
} from '@/src/lib/crm-workflow/triggers'
import {
  parseCrmWorkflowDefinition,
  triggerTypeToPrisma,
} from '@/src/mappers/crm-workflow.mapper'
import {
  CrmWorkflowRepository,
  CrmWorkflowRunRepository,
  type CrmWorkflowWithActiveVersion,
} from '@/src/repositories/crm-workflow.repository'
import { CrmWorkflowTriggerRepository } from '@/src/repositories/crm-workflow-trigger.repository'
import { runCrmWorkflow } from '@/src/services/crm-workflow-runner'

/** The system trigger of a workflow's active version, when it has one. */
export function systemTriggerOf(wf: CrmWorkflowWithActiveVersion): {
  definition: ReturnType<typeof parseCrmWorkflowDefinition>
  trigger: SystemTriggerData
} | null {
  if (!wf.activeVersion) return null
  const definition = parseCrmWorkflowDefinition(wf.activeVersion.definition)
  const data = definition.trigger.data
  if (!data || !isSystemTriggerType(data.type)) return null
  return { definition, trigger: data as SystemTriggerData }
}

/**
 * Starts one run of a workflow for a system event, once: the (workflow, event)
 * claim is taken first, so a replayed webhook or a scan overlap never runs the
 * workflow twice. The run has no starter and acts as the workflow's creator,
 * like the webhook and newsletter triggers. Returns whether a run started.
 */
export async function startSystemTriggerRun(params: {
  workflow: CrmWorkflowWithActiveVersion
  definition: ReturnType<typeof parseCrmWorkflowDefinition>
  trigger: SystemTriggerData
  payload: CrmWorkflowTriggerPayload
}): Promise<boolean> {
  const { workflow, definition, trigger, payload } = params
  const version = workflow.activeVersion
  if (!version) return false
  const dedupeKey = triggerDedupeKey(trigger.type, payload.refId)

  const claim = await CrmWorkflowTriggerRepository.claim({
    workflowId: workflow.id,
    workspaceId: workflow.workspaceId,
    dedupeKey,
  })
  if (!claim.ok || !claim.value) return false

  const run = await CrmWorkflowRunRepository.create({
    workflowId: workflow.id,
    versionId: version.id,
    triggerType: triggerTypeToPrisma(trigger.type),
    triggerPayload: payload as object,
    startedById: null,
  })
  if (!run.ok) {
    await CrmWorkflowTriggerRepository.release(workflow.id, dedupeKey)
    return false
  }

  void runCrmWorkflow({
    runId: run.value.id,
    workspaceId: workflow.workspaceId,
    actingUserId: workflow.createdById,
    definition,
    triggerType: trigger.type,
    triggerPayload: payload,
    testMode: false,
  }).catch(() => {
    // errors are persisted on the CrmWorkflowRun by the runner.
  })
  return true
}

export type SystemTriggerCandidate = {
  workflow: CrmWorkflowWithActiveVersion
  definition: ReturnType<typeof parseCrmWorkflowDefinition>
  trigger: SystemTriggerData
}

export const CrmWorkflowSystemTriggerService = {
  /** ACTIVE workflows of the workspace whose trigger is `kind`. */
  async findCandidates(
    workspaceId: string,
    kind: CrmWorkflowSystemTriggerType,
  ): Promise<SystemTriggerCandidate[]> {
    const list = await CrmWorkflowRepository.findActiveByWorkspace(workspaceId)
    if (!list.ok) return []
    return list.value.flatMap((workflow) => {
      const found = systemTriggerOf(workflow)
      return found && found.trigger.type === kind
        ? [{ workflow, ...found }]
        : []
    })
  },

  /**
   * Starts the candidates whose filters accept the payload. Idempotent per
   * workflow and `refId`. Returns how many runs started; callers wrap it in
   * `emitWorkflowTrigger`, which never lets an error out.
   */
  async dispatch(
    candidates: SystemTriggerCandidate[],
    payload: CrmWorkflowTriggerPayload,
  ): Promise<number> {
    let started = 0
    for (const candidate of candidates) {
      if (!matchesSystemTrigger(candidate.trigger, payload)) continue
      try {
        if (await startSystemTriggerRun({ ...candidate, payload })) started++
      } catch (error) {
        logger.warn('crm.workflow.system_trigger_failed', {
          component: 'CrmWorkflowSystemTriggerService',
          workflowId: candidate.workflow.id,
          kind: payload.event,
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }
    return started
  },
}
