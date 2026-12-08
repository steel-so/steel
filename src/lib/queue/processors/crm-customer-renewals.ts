import type { Job } from 'bullmq'
import { logger } from '@/lib/axiom/logger'
import type { CrmRenewalScanResultDTO } from '@/src/schemas/crm-customer-growth.schema'
import { CrmCustomerRenewalService } from '@/src/services/crm-customer-renewal.service'

/**
 * Daily scan of the customer contracts (job `customer-renewal-scan` of the
 * `crm-deals` queue): opens the renewal deal `renewalLeadDays` before a
 * contract's due date, warns the account owner at 90/60/30/7 days and on
 * expiry, and marks overdue contracts expired. Idempotent per contract and
 * term, so a retry never duplicates a deal or a notice.
 */
export async function processCrmCustomerRenewals(
  job: Job<{ workspaceId?: string }>,
): Promise<CrmRenewalScanResultDTO> {
  const result = await CrmCustomerRenewalService.renewalTick({
    workspaceId: job.data?.workspaceId,
  })
  if (!result.ok) {
    throw new Error(
      `crm-deals customer renewal scan failed: ${result.error.code} ${result.error.message}`,
    )
  }
  logger.info('queue.crm_deals.customer_renewal_completed', {
    component: 'Worker',
    jobId: job.id,
    ...result.value,
  })
  return result.value
}
