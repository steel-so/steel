import type { Job } from 'bullmq'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/services/apollo-keyword-validation.service', () => ({
  ApolloKeywordValidationService: { run: vi.fn() },
}))

import { ApolloKeywordValidationJob } from '@/src/lib/queue/jobs'
import { processApolloKeywordValidation } from '@/src/lib/queue/processors/apollo-keyword-validation'
import { ApolloKeywordValidationService } from '@/src/services/apollo-keyword-validation.service'

const run = vi.mocked(ApolloKeywordValidationService.run)
const job = (name: string) => ({ name, id: 'j1', data: {} }) as unknown as Job

beforeEach(() => vi.clearAllMocks())

describe('processApolloKeywordValidation', () => {
  it('returns the tick counters', async () => {
    run.mockResolvedValue(ok({ checked: 3, stopped: null }))
    const result = await processApolloKeywordValidation(
      job(ApolloKeywordValidationJob.RunTick),
    )
    expect(result).toEqual({ checked: 3, stopped: null })
  })

  it('returns the error code instead of throwing', async () => {
    run.mockResolvedValue(err(databaseError('x')))
    const result = await processApolloKeywordValidation(
      job(ApolloKeywordValidationJob.RunTick),
    )
    expect(result).toEqual({ error: 'DATABASE_ERROR' })
  })

  it('throws on an unknown job name', async () => {
    await expect(processApolloKeywordValidation(job('other'))).rejects.toThrow(
      'Unknown apollo-keyword-validation job: other (id=j1)',
    )
  })
})
