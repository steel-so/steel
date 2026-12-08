import type { Job } from 'bullmq'
import { logger } from '@/lib/axiom/logger'
import { CrmLeadSignalService } from '@/src/services/crm-lead-signal.service'
import { CrmLeadInactivityJob } from '../jobs'

const IDLE_DAYS = 30
const BATCH = 500

type TickResult = { candidates: number; marked: number }

export async function processCrmLeadInactivity(job: Job): Promise<TickResult> {
  switch (job.name) {
    case CrmLeadInactivityJob.RunTick: {
      const result = await CrmLeadSignalService.markIdleLeads(
        new Date(),
        IDLE_DAYS,
        BATCH,
      )
      if (!result.ok) {
        // Batch read failed: throw so BullMQ retries.
        throw new Error(
          `Failed to mark idle CRM leads: ${result.error.code} (${result.error.message})`,
        )
      }
      logger.info('queue.crm_lead_inactivity.tick_completed', {
        component: 'Worker',
        jobId: job.id,
        ...result.value,
      })
      return result.value
    }
    default:
      throw new Error(
        `Unknown crm-lead-inactivity job: ${job.name} (id=${job.id ?? 'unknown'})`,
      )
  }
}
