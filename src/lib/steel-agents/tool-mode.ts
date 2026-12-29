import { isAlwaysConfirmTool } from '@/src/lib/ai/tools/always-confirm'
import type { AiToolKind } from '@/src/lib/ai/tools/types'

export type SteelAgentToolMode = 'AUTO' | 'APPROVAL'

/**
 * How a configured tool really runs. Owner decision (2026-10-06): DELETE
 * tools always require approval, whatever was saved; READ tools never need
 * one (the mode only matters for writes). Tools on the always-confirm list
 * (ADRs 0078 and 0092: spend credits, reach a customer) need approval too when `toolName` is
 * given.
 */
export function effectiveToolMode(
  kind: AiToolKind | undefined,
  mode: SteelAgentToolMode,
  toolName?: string,
): SteelAgentToolMode {
  if (kind === 'DELETE') return 'APPROVAL'
  if (toolName && isAlwaysConfirmTool({ name: toolName })) return 'APPROVAL'
  return mode
}

/**
 * Tools an agent never gets in a SCHEDULED run, whatever it was configured
 * with (ADR 0078): the weekly routine only prospects and proposes the import;
 * the draft and the launch proposal stay for the conversation, where a person
 * is present to complete sender and legal basis.
 */
export const SCHEDULED_RUN_BLOCKED_TOOLS: ReadonlySet<string> = new Set([
  'crm_campaign_save_draft',
  'crm_campaign_propose_launch',
])

export function isToolBlockedInRun(
  toolName: string,
  triggerType: 'SCHEDULE' | 'EVENT' | 'MANUAL',
): boolean {
  return triggerType === 'SCHEDULE' && SCHEDULED_RUN_BLOCKED_TOOLS.has(toolName)
}
