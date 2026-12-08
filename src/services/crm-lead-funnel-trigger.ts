import { logger } from '@/lib/axiom/logger'
import {
  type CrmLeadFunnelRef,
  CrmLeadFunnelRepository,
} from '@/src/repositories/crm-lead-funnel.repository'
import {
  CrmLeadAutomationService,
  type LeadAutomationEvent,
} from './crm-lead-automation.service'

export type { CrmLeadFunnelRef }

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
  ): Promise<void> {
    try {
      const leadId = await CrmLeadFunnelRepository.findLeadId(ref)
      if (!leadId.ok || !leadId.value) return

      const result = await CrmLeadAutomationService.trigger({
        workspaceId: ref.workspaceId,
        leadId: leadId.value,
        event,
        source,
        refId,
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
  },
}
