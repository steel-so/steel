import { logger } from '@/lib/axiom/logger'
import { runAsSystem } from '@/src/lib/db-scope'
import {
  type CrmLeadFunnelRef,
  CrmLeadFunnelRepository,
} from '@/src/repositories/crm-lead-funnel.repository'
import {
  CrmLeadAutomationService,
  type LeadAutomationEvent,
  type LeadAutomationInput,
} from './crm-lead-automation.service'

export type { CrmLeadFunnelRef }

/** Why the sale was lost, carried by a `SALE_LOST` trigger. */
export type FunnelLossReason = Pick<
  LeadAutomationInput,
  'lossReason' | 'lossDetail' | 'lossResumeAt'
>

/**
 * Single entry point of the sales-side funnel events: finds the lead behind
 * whatever record the host flow holds and triggers the automation. Never
 * throws and never rejects, so callers fire it with `void` and the host flow
 * is not affected by a failure here.
 */
export const CrmLeadFunnelTrigger = {
  async fire(
    ref: CrmLeadFunnelRef,
    event: LeadAutomationEvent,
    source: string,
    refId?: string,
    loss?: FunnelLossReason,
  ): Promise<void> {
    return runAsSystem(async () => {
      try {
        const leadId = await CrmLeadFunnelRepository.findLeadId(ref)
        if (!leadId.ok || !leadId.value) return

        const result = await CrmLeadAutomationService.trigger({
          workspaceId: ref.workspaceId,
          leadId: leadId.value,
          event,
          source,
          refId,
          opportunityId: ref.opportunityId ?? undefined,
          ...loss,
        })
        if (!result.ok) {
          logger.warn('crm.lead_funnel.trigger_failed', {
            event,
            source,
            leadId: leadId.value,
            code: result.error.code,
          })
        }
      } catch (error) {
        logger.error('crm.lead_funnel.trigger_crashed', {
          event,
          source,
          message: error instanceof Error ? error.message : String(error),
        })
      }
    })
  },
}
