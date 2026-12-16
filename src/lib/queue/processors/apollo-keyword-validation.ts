import type { Job } from 'bullmq'
import { logger } from '@/lib/axiom/logger'
import { ApolloKeywordValidationService } from '@/src/services/apollo-keyword-validation.service'
import { ApolloKeywordValidationJob } from '../jobs'

type RunResult = { checked: number; stopped: string | null } | { error: string }

/**
 * One batch of the zero-credit keyword count. Domain failures come back as a
 * result (the queue has `attempts: 1`: the next tick resumes by staleness).
 */
export async function processApolloKeywordValidation(
  job: Job,
): Promise<RunResult> {
  switch (job.name) {
    case ApolloKeywordValidationJob.RunTick: {
      const result = await ApolloKeywordValidationService.run()
      if (!result.ok) {
        logger.error('queue.apollo_keyword_validation.failed', {
          component: 'Worker',
          jobId: job.id,
          code: result.error.code,
        })
        return { error: result.error.code }
      }
      logger.info('queue.apollo_keyword_validation.tick_completed', {
        component: 'Worker',
        jobId: job.id,
        ...result.value,
      })
      return result.value
    }
    default:
      throw new Error(
        `Unknown apollo-keyword-validation job: ${job.name} (id=${job.id ?? 'unknown'})`,
      )
  }
}
