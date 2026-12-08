import type { Job } from 'bullmq'
import { logger } from '@/lib/axiom/logger'
import {
  CrmWorkflowTriggerScanService,
  type TriggerScanResult,
} from '@/src/services/crm-workflow-trigger-scan.service'
import { CrmWorkflowTriggersJob } from '../jobs'

/**
 * Queue `crm-workflow-triggers`: the timer based workflow triggers. Each scan
 * claims every (workflow, event) once, so a retried or overlapping run never
 * starts a workflow twice.
 */
export async function processCrmWorkflowTriggers(
  job: Job,
): Promise<TriggerScanResult> {
  switch (job.name) {
    case CrmWorkflowTriggersJob.NoResponseScan: {
      const result = await CrmWorkflowTriggerScanService.scanNoResponse(
        new Date(),
      )
      if (!result.ok) {
        throw new Error(
          `crm-workflow-triggers no-response failed: ${result.error.code} ${result.error.message}`,
        )
      }
      logger.info('queue.crm_workflow_triggers.no_response_completed', {
        component: 'Worker',
        jobId: job.id,
        ...result.value,
      })
      return result.value
    }
    case CrmWorkflowTriggersJob.ContractExpiryScan: {
      const now = new Date()
      const result = await CrmWorkflowTriggerScanService.scanContractExpiry(now)
      if (!result.ok) {
        throw new Error(
          `crm-workflow-triggers contract expiry failed: ${result.error.code} ${result.error.message}`,
        )
      }
      // Housekeeping rides the daily scan; its failure must not re-run it.
      const pruned = await CrmWorkflowTriggerScanService.pruneDeliveries(now)
      logger.info('queue.crm_workflow_triggers.contract_expiry_completed', {
        component: 'Worker',
        jobId: job.id,
        ...result.value,
        pruned: pruned.ok ? pruned.value : null,
      })
      return result.value
    }
    default:
      throw new Error(
        `Unknown crm-workflow-triggers job: ${job.name} (id=${job.id ?? 'unknown'})`,
      )
  }
}
