import type { Job } from 'bullmq'
import { logger } from '@/lib/axiom/logger'
import { CrmNotificationService } from '@/src/services/crm-notification.service'
import { CrmProposalPendingService } from '@/src/services/crm-proposal-pending.service'
import { CrmNotificationsJob } from '../jobs'

/**
 * `crm-notifications` queue: the daily pending-proposal scan and the 5-minute
 * release of the notices held by the quiet hours.
 */
export async function processCrmNotifications(job: Job): Promise<unknown> {
  switch (job.name) {
    case CrmNotificationsJob.ProposalPendingScan: {
      const result = await CrmProposalPendingService.scan()
      if (!result.ok) {
        // Batch read failed: throw so BullMQ retries.
        throw new Error(
          `Failed to scan pending CRM proposals: ${result.error.code} (${result.error.message})`,
        )
      }
      logger.info('queue.crm_notifications.proposal_pending_completed', {
        component: 'Worker',
        jobId: job.id,
        ...result.value,
      })
      return result.value
    }
    case CrmNotificationsJob.ReleaseDeferred: {
      const result = await CrmNotificationService.releaseDeferred()
      logger.info('queue.crm_notifications.release_completed', {
        component: 'Worker',
        jobId: job.id,
        ...result,
      })
      return result
    }
    default:
      throw new Error(
        `Unknown crm-notifications job: ${job.name} (id=${job.id ?? 'unknown'})`,
      )
  }
}
