import type {
  CrmWorkflowRunStatus,
  CrmWorkflowRunStepStatus,
} from '@/src/schemas/crm-workflow.schema'
import { WORKFLOW_CONTROL_NODES } from './action-catalog'

/**
 * How a run that walked the whole graph ends:
 *
 * - FAILED when any step failed;
 * - COMPLETED when at least one step that does something (not a filter, a
 *   branch or a wait) completed;
 * - SKIPPED when nothing was done and something was held back on purpose (a
 *   filter that did not match, a send blocked by the block list);
 * - COMPLETED otherwise (an empty flow is not an error).
 */
export interface StepSummary {
  nodeType: string
  status: CrmWorkflowRunStepStatus
}

const CONTROL = new Set<string>(WORKFLOW_CONTROL_NODES)

export function finalRunStatus(
  steps: readonly StepSummary[],
  failed: boolean,
): Extract<CrmWorkflowRunStatus, 'COMPLETED' | 'FAILED' | 'SKIPPED'> {
  if (failed || steps.some((step) => step.status === 'FAILED')) return 'FAILED'
  const didSomething = steps.some(
    (step) => step.status === 'COMPLETED' && !CONTROL.has(step.nodeType),
  )
  if (didSomething) return 'COMPLETED'
  return steps.some((step) => step.status === 'SKIPPED')
    ? 'SKIPPED'
    : 'COMPLETED'
}

/** A step output flagged `skipped` is a gate (block, opt-out...), not a failure. */
export function stepStatusOf(output: unknown): 'COMPLETED' | 'SKIPPED' {
  return output !== null &&
    typeof output === 'object' &&
    (output as { skipped?: unknown }).skipped === true
    ? 'SKIPPED'
    : 'COMPLETED'
}

/** Statuses a run can still leave: the ones a cancel or a rerun looks at. */
export const OPEN_RUN_STATUSES = ['PENDING', 'RUNNING', 'WAITING'] as const

/** Never keeps a stack, a connection string or a long payload in the log. */
export function safeErrorMessage(cause: unknown): string {
  const raw = cause instanceof Error ? cause.message : String(cause)
  const firstLine = raw.split('\n')[0] ?? ''
  return firstLine.slice(0, 500)
}
