import { ok, type Result } from '@/src/lib/result'

/**
 * Minimal stub: the `funnel-foundation` branch owns the real implementation
 * of this file and its version must win on merge.
 */
export type LeadAutomationEvent =
  | 'LEARN_MORE_CLICK'
  | 'COMMERCIAL_INTEREST'
  | 'SERVICE_STARTED'
  | 'DEMO_SCHEDULED'
  | 'DEMO_DONE'
  | 'PROPOSAL_SENT'
  | 'PROPOSAL_AWAITING_APPROVAL'
  | 'SALE_CONFIRMED'
  | 'SALE_LOST'

export interface LeadAutomationInput {
  workspaceId: string
  leadId: string
  event: LeadAutomationEvent
  source: string
  refId?: string
}

export const CrmLeadAutomationService = {
  async trigger(
    _input: LeadAutomationInput,
  ): Promise<Result<{ applied: boolean; reason?: string }>> {
    return ok({ applied: false })
  },
}
