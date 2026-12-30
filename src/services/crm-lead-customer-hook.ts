import { logger } from '@/lib/axiom/logger'
import { runAsSystem } from '@/src/lib/db-scope'
import { CrmCustomerService } from './crm-customer.service'

/**
 * Sale-confirmed hook: a lead that just became WON gets its customer record
 * (`ensureFromLead` is idempotent). Fire-and-forget: it never throws and never
 * rejects, so a failure is logged and the sale itself is not affected.
 */
export function ensureCustomerForWonLead(
  ...args: Parameters<typeof saveCustomer>
) {
  return runAsSystem(() => saveCustomer(...args))
}

async function saveCustomer(input: {
  workspaceId: string
  leadId: string
  opportunityId?: string
  actorId?: string | null
}): Promise<void> {
  try {
    const result = await CrmCustomerService.ensureFromLead(input)
    if (!result.ok) {
      logger.warn('crm.lead_won.customer_failed', {
        workspaceId: input.workspaceId,
        leadId: input.leadId,
        code: result.error.code,
      })
    }
  } catch (error) {
    logger.error('crm.lead_won.customer_crashed', {
      workspaceId: input.workspaceId,
      leadId: input.leadId,
      message: error instanceof Error ? error.message : String(error),
    })
  }
}
