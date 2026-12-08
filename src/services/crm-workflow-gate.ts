import { logger } from '@/lib/axiom/logger'
import { CrmTimelineService } from '@/src/lib/crm-timeline'
import {
  deriveRunSubject,
  timelineEntityOf,
} from '@/src/lib/crm-workflow/subject'
import {
  CrmWorkflowGateRepository,
  type StepOutcome,
} from '@/src/repositories/crm-workflow-gate.repository'

/**
 * Fail-open helpers the runner leans on between steps. A read that fails here
 * never stops a run: the worst case is that a pause or a cancel takes effect
 * one step later.
 */

export type GateDecision = 'continue' | 'cancel' | 'hold'

export async function checkGate(runId: string): Promise<GateDecision> {
  try {
    const gate = await CrmWorkflowGateRepository.findGate(runId)
    if (!gate.ok || !gate.value) return 'continue'
    const { status, deleted, inFlightPolicy, runStatus } = gate.value
    if (runStatus === 'CANCELED') return 'cancel'
    if (status === 'CANCELED' || deleted) return 'cancel'
    if (status === 'PAUSED' && inFlightPolicy === 'HOLD') return 'hold'
    return 'continue'
  } catch {
    return 'continue'
  }
}

/** True when this caller owns the waiting run (or the check could not be made). */
export async function claimWaitingRun(
  runId: string,
  stepId: string | null,
): Promise<boolean> {
  try {
    const claimed = await CrmWorkflowGateRepository.claimWaiting(runId, stepId)
    return claimed.ok ? claimed.value : true
  } catch {
    return true
  }
}

export async function loadRunSteps(
  runId: string,
): Promise<StepOutcome[] | null> {
  try {
    const steps = await CrmWorkflowGateRepository.listSteps(runId)
    return steps.ok ? steps.value : null
  } catch {
    return null
  }
}

/** Reads the paused state of a run held by a pause: the delay stays recorded. */
export async function holdDelayedRun(runId: string): Promise<void> {
  try {
    await CrmWorkflowGateRepository.markDelayHeld(runId)
  } catch {
    // The delayed job fires again on resume; nothing else to do.
  }
}

export async function holdRunningRun(
  runId: string,
  state: Parameters<typeof CrmWorkflowGateRepository.markHeld>[1],
): Promise<void> {
  try {
    await CrmWorkflowGateRepository.markHeld(runId, state)
  } catch {
    // Without the hold the run simply continues.
  }
}

/** Writes the run outcome on the unified timeline of the record it was about. */
export async function recordRunTimeline(input: {
  workspaceId: string
  runId: string
  workflowName: string
  triggerType: string
  triggerPayload: unknown
  status: 'COMPLETED' | 'FAILED' | 'SKIPPED' | 'CANCELED'
  outcome: string | null
  error: string | null
}): Promise<void> {
  try {
    const subject = deriveRunSubject(input.triggerType, input.triggerPayload)
    const type = timelineEntityOf(subject.entityType)
    if (!type || !subject.entityId) return
    const label = {
      COMPLETED: 'concluída',
      FAILED: 'falhou',
      SKIPPED: 'sem efeito',
      CANCELED: 'cancelada',
    }[input.status]
    await CrmTimelineService.record({
      workspaceId: input.workspaceId,
      entity: { type, id: subject.entityId },
      category:
        input.status === 'FAILED' ? 'CAMPAIGN_RECEIVED' : 'COMMERCIAL_MOVE',
      action: `workflow.run.${input.status.toLowerCase()}`,
      summary: `Automação "${input.workflowName}" ${label}${
        input.outcome ? `: ${input.outcome}` : ''
      }${input.error ? ` (${input.error})` : ''}`,
      origin: 'AUTOMATION',
      source: 'workflow',
      refType: 'workflow-run',
      refId: input.runId,
    })
  } catch (cause) {
    logger.warn('crm_workflow.timeline_failed', {
      runId: input.runId,
      reason: cause instanceof Error ? cause.message : String(cause),
    })
  }
}
