import { ok, type Result } from '@/src/lib/result'

/**
 * Minimal stand-in of the funnel foundation service. The foundation branch
 * owns the real implementation: its version wins on merge.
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
