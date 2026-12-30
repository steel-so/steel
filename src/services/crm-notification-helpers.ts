import type {
  CrmNotificationKindId,
  CrmNotificationPayloads,
} from '@/src/lib/crm-notification-catalog'
import { runAsSystem } from '@/src/lib/db-scope'
import {
  CrmNotificationService,
  type CrmNotifyResult,
} from './crm-notification.service'

/**
 * One fire-and-forget helper per catalog kind, so a producer writes
 * `void notifyCrmLeadReplied({ workspaceId, ... })` after its business write.
 * Each resolves to how many notices were created (delivered, held by the
 * quiet hours or grouped in the digest) and never throws. The catalog owns
 * the copy, the link, the recipients and the limits: see
 * `src/lib/crm-notification-catalog.ts`.
 */

export function notifiedCount(result: CrmNotifyResult): number {
  return result.delivered + result.deferred + result.digested
}

/** `R$ 1.200,00`, or `null` when there is no amount. */
export function formatBrl(amount: number | null | undefined): string | null {
  if (amount === null || amount === undefined) return null
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(amount)
}

type Input<K extends CrmNotificationKindId> = CrmNotificationPayloads[K] & {
  workspaceId: string
}

async function run<K extends CrmNotificationKindId>(
  kind: K,
  input: Input<K>,
): Promise<number> {
  return notifiedCount(
    await runAsSystem(() => CrmNotificationService.notify(kind, input)),
  )
}

export const notifyCrmLeadAssignedKind = (input: Input<'LEAD_ASSIGNED'>) =>
  run('LEAD_ASSIGNED', input)

/** Lead reached the Qualificado stage → owner and managers. */
export const notifyCrmLeadQualified = (input: Input<'LEAD_QUALIFIED'>) =>
  run('LEAD_QUALIFIED', input)

/** Opportunity created → its owner. */
export const notifyCrmOpportunityCreated = (
  input: Input<'OPPORTUNITY_CREATED'>,
) => run('OPPORTUNITY_CREATED', input)

/** The AI found commercial interest in a message → the lead owner. */
export const notifyCrmCommercialInterest = (
  input: Input<'COMMERCIAL_INTEREST_AI'>,
) => run('COMMERCIAL_INTEREST_AI', input)

/** A lead changed stage without a human, with a "Reverter" link. */
export const notifyCrmStageAutoChanged = (input: Input<'STAGE_AUTO_CHANGED'>) =>
  run('STAGE_AUTO_CHANGED', input)

/** The lead answered on WhatsApp or e-mail → the lead owner. */
export const notifyCrmLeadReplied = (input: Input<'LEAD_REPLIED'>) =>
  run('LEAD_REPLIED', input)

/** A proposal sent/viewed with no answer, or awaiting approval. */
export const notifyCrmProposalPending = (input: Input<'PROPOSAL_PENDING'>) =>
  run('PROPOSAL_PENDING', input)

export const notifyCrmFollowupOverdue = (input: Input<'FOLLOWUP_OVERDUE'>) =>
  run('FOLLOWUP_OVERDUE', input)

export const notifyCrmSaleWon = (input: Input<'SALE_WON'>) =>
  run('SALE_WON', input)

/** Sales goal close to its deadline (sales-goals slice). */
export const notifyCrmGoalDeadlineNear = (input: Input<'GOAL_DEADLINE_NEAR'>) =>
  run('GOAL_DEADLINE_NEAR', input)

/** Sales goal reached (sales-goals slice). */
export const notifyCrmGoalReached = (input: Input<'GOAL_REACHED'>) =>
  run('GOAL_REACHED', input)

/** Sales goal crossed a progress threshold; one notice per goal, period and threshold. */
export const notifyCrmGoalProgress = (input: Input<'GOAL_PROGRESS'>) =>
  run('GOAL_PROGRESS', input)

/** Sales goal at risk: little time left and far from the target. */
export const notifyCrmGoalAtRisk = (input: Input<'GOAL_AT_RISK'>) =>
  run('GOAL_AT_RISK', input)

/** A contract entered a renewal window; one notice per contract, term end and window. */
export const notifyCrmContractExpiringKind = (
  input: Input<'CONTRACT_EXPIRING'>,
) => run('CONTRACT_EXPIRING', input)
