import type { Job } from 'bullmq'
import { logger } from '@/lib/axiom/logger'
import { CrmGoalEvaluationService } from '@/src/services/crm-goal-evaluation.service'
import { CrmGoalsJob } from '../jobs'

type GoalsTickResult = Record<string, number>

/**
 * Queue `crm-goals`: `evaluate-alerts` announces goal progress, completion
 * and risk; `close-periods` snapshots finished periods. Both are idempotent
 * (unique alert and result rows), so a retry never repeats a notification.
 */
export async function processCrmGoals(job: Job): Promise<GoalsTickResult> {
  switch (job.name) {
    case CrmGoalsJob.EvaluateAlerts: {
      const result = await CrmGoalEvaluationService.evaluateAlerts()
      if (!result.ok) {
        throw new Error(
          `crm-goals evaluate failed: ${result.error.code} ${result.error.message}`,
        )
      }
      logger.info('queue.crm_goals.evaluate_completed', {
        component: 'Worker',
        jobId: job.id,
        ...result.value,
      })
      return result.value
    }
    case CrmGoalsJob.ClosePeriods: {
      const result = await CrmGoalEvaluationService.closePeriods()
      if (!result.ok) {
        throw new Error(
          `crm-goals close failed: ${result.error.code} ${result.error.message}`,
        )
      }
      logger.info('queue.crm_goals.close_completed', {
        component: 'Worker',
        jobId: job.id,
        ...result.value,
      })
      return result.value
    }
    default:
      throw new Error(
        `Unknown crm-goals job: ${job.name} (id=${job.id ?? 'unknown'})`,
      )
  }
}
