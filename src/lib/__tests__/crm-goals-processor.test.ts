import type { Job } from 'bullmq'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { err, ok } from '@/src/lib/result'
import { databaseError } from '@/src/errors'

const mocks = vi.hoisted(() => ({
  evaluateAlerts: vi.fn(),
  closePeriods: vi.fn(),
}))

vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/services/crm-goal-evaluation.service', () => ({
  CrmGoalEvaluationService: {
    evaluateAlerts: mocks.evaluateAlerts,
    closePeriods: mocks.closePeriods,
  },
}))

import { CrmGoalsJob, QueueName } from '@/src/lib/queue/jobs'
import { processCrmGoals } from '@/src/lib/queue/processors/crm-goals'
import { CrmGoalAlertsCron, CrmGoalCloseCron } from '@/src/lib/queue/retention'

const job = (name: string) => ({ name, id: 'j1', data: {} }) as unknown as Job

beforeEach(() => {
  vi.clearAllMocks()
})

describe('processCrmGoals', () => {
  it('registers the queue name and the crons', () => {
    expect(QueueName.CrmGoals).toBe('crm-goals')
    expect(CrmGoalAlertsCron).toBe('*/15 * * * *')
    expect(CrmGoalCloseCron).toBe('7 * * * *')
  })

  it('evaluates alerts and returns the tick result', async () => {
    mocks.evaluateAlerts.mockResolvedValue(
      ok({ goals: 3, alerts: 2, notified: 2 }),
    )
    await expect(
      processCrmGoals(job(CrmGoalsJob.EvaluateAlerts)),
    ).resolves.toEqual({ goals: 3, alerts: 2, notified: 2 })
    expect(mocks.closePeriods).not.toHaveBeenCalled()
  })

  it('closes periods', async () => {
    mocks.closePeriods.mockResolvedValue(ok({ goals: 3, closed: 4 }))
    await expect(
      processCrmGoals(job(CrmGoalsJob.ClosePeriods)),
    ).resolves.toEqual({ goals: 3, closed: 4 })
  })

  it('throws on a failed tick so BullMQ retries', async () => {
    mocks.evaluateAlerts.mockResolvedValue(err(databaseError('boom')))
    await expect(
      processCrmGoals(job(CrmGoalsJob.EvaluateAlerts)),
    ).rejects.toThrow('crm-goals evaluate failed')
    mocks.closePeriods.mockResolvedValue(err(databaseError('boom')))
    await expect(
      processCrmGoals(job(CrmGoalsJob.ClosePeriods)),
    ).rejects.toThrow('crm-goals close failed')
  })

  it('rejects unknown jobs', async () => {
    await expect(processCrmGoals(job('nope'))).rejects.toThrow(
      'Unknown crm-goals job: nope (id=j1)',
    )
  })
})
