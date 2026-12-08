import type { Job } from 'bullmq'
import { logger } from '@/lib/axiom/logger'
import { IntegrationAlertsService } from '@/src/services/integration-alerts.service'
import { IntegrationStatusScanJob } from '../jobs'

type TickResult = {
  workspaces: number
  notified: number
  cleared: number
}

export async function processIntegrationStatusScan(
  job: Job,
): Promise<TickResult> {
  switch (job.name) {
    case IntegrationStatusScanJob.RunTick: {
      const result = await IntegrationAlertsService.scan()
      if (!result.ok) {
        throw new Error(
          `Failed to scan integrations: ${result.error.code} (${result.error.message})`,
        )
      }
      logger.info('queue.integration_status_scan.tick_completed', {
        component: 'Worker',
        jobId: job.id,
        ...result.value,
      })
      return result.value
    }
    default:
      throw new Error(
        `Unknown integration-status-scan job: ${job.name} (id=${job.id ?? 'unknown'})`,
      )
  }
}
