import { beforeEach, describe, expect, it, vi } from 'vitest'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/repositories/crm-workflow-gate.repository')
vi.mock('@/src/lib/crm-timeline', () => ({
  CrmTimelineService: { record: vi.fn() },
}))

import { logger } from '@/lib/axiom/logger'
import { CrmTimelineService } from '@/src/lib/crm-timeline'
import { CrmWorkflowGateRepository } from '@/src/repositories/crm-workflow-gate.repository'
import {
  checkGate,
  claimWaitingRun,
  holdDelayedRun,
  holdRunningRun,
  loadRunSteps,
  recordRunTimeline,
} from '../crm-workflow-gate'

const repo = vi.mocked(CrmWorkflowGateRepository)
const timeline = vi.mocked(CrmTimelineService)
const failure = err({ code: 'INTERNAL', message: 'x' } as never)

function gate(over: Record<string, unknown>) {
  return ok({
    status: 'ACTIVE',
    deleted: false,
    inFlightPolicy: 'CONTINUE',
    runStatus: 'RUNNING',
    ...over,
  } as never)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('checkGate()', () => {
  it('should continue when the read fails', async () => {
    repo.findGate.mockResolvedValue(failure)
    expect(await checkGate('r1')).toBe('continue')
  })

  it('should continue when the gate is missing', async () => {
    repo.findGate.mockResolvedValue(ok(null))
    expect(await checkGate('r1')).toBe('continue')
  })

  it('should cancel when the run is canceled', async () => {
    repo.findGate.mockResolvedValue(gate({ runStatus: 'CANCELED' }))
    expect(await checkGate('r1')).toBe('cancel')
  })

  it('should cancel when the workflow is canceled', async () => {
    repo.findGate.mockResolvedValue(gate({ status: 'CANCELED' }))
    expect(await checkGate('r1')).toBe('cancel')
  })

  it('should cancel when the workflow is deleted', async () => {
    repo.findGate.mockResolvedValue(gate({ deleted: true }))
    expect(await checkGate('r1')).toBe('cancel')
  })

  it('should hold when paused with the hold policy', async () => {
    repo.findGate.mockResolvedValue(
      gate({ status: 'PAUSED', inFlightPolicy: 'HOLD' }),
    )
    expect(await checkGate('r1')).toBe('hold')
  })

  it('should continue when paused without the hold policy', async () => {
    repo.findGate.mockResolvedValue(gate({ status: 'PAUSED' }))
    expect(await checkGate('r1')).toBe('continue')
  })

  it('should continue when the read throws', async () => {
    repo.findGate.mockRejectedValue(new Error('boom'))
    expect(await checkGate('r1')).toBe('continue')
  })
})

describe('claimWaitingRun()', () => {
  it('should return the claim result', async () => {
    repo.claimWaiting.mockResolvedValue(ok(false))
    expect(await claimWaitingRun('r1', 's1')).toBe(false)
  })

  it('should claim when the check fails', async () => {
    repo.claimWaiting.mockResolvedValue(failure)
    expect(await claimWaitingRun('r1', null)).toBe(true)
  })

  it('should claim when the check throws', async () => {
    repo.claimWaiting.mockRejectedValue(new Error('boom'))
    expect(await claimWaitingRun('r1', null)).toBe(true)
  })
})

describe('loadRunSteps()', () => {
  it('should return the steps', async () => {
    repo.listSteps.mockResolvedValue(ok([] as never))
    expect(await loadRunSteps('r1')).toEqual([])
  })

  it('should return null on failure', async () => {
    repo.listSteps.mockResolvedValue(failure)
    expect(await loadRunSteps('r1')).toBeNull()
  })

  it('should return null when it throws', async () => {
    repo.listSteps.mockRejectedValue(new Error('boom'))
    expect(await loadRunSteps('r1')).toBeNull()
  })
})

describe('holdDelayedRun() and holdRunningRun()', () => {
  it('should mark the delay as held', async () => {
    repo.markDelayHeld.mockResolvedValue(ok(undefined))
    await holdDelayedRun('r1')
    expect(repo.markDelayHeld).toHaveBeenCalledWith('r1')
  })

  it('should swallow a delay hold failure', async () => {
    repo.markDelayHeld.mockRejectedValue(new Error('boom'))
    await expect(holdDelayedRun('r1')).resolves.toBeUndefined()
  })

  it('should mark the run as held', async () => {
    repo.markHeld.mockResolvedValue(ok(undefined))
    await holdRunningRun('r1', {} as never)
    expect(repo.markHeld).toHaveBeenCalledWith('r1', {})
  })

  it('should swallow a run hold failure', async () => {
    repo.markHeld.mockRejectedValue(new Error('boom'))
    await expect(holdRunningRun('r1', {} as never)).resolves.toBeUndefined()
  })
})

describe('recordRunTimeline()', () => {
  const base = {
    workspaceId: 'ws1',
    runId: 'r1',
    workflowName: 'Boas-vindas',
    triggerType: 'RECORD_IS_CREATED',
    triggerPayload: { entityType: 'lead', entityId: 'l1' },
    status: 'COMPLETED' as const,
    outcome: null,
    error: null,
  }

  it('should skip when the run has no timeline entity', async () => {
    await recordRunTimeline({ ...base, triggerPayload: {} })
    expect(timeline.record).not.toHaveBeenCalled()
  })

  it('should skip when the entity type is unknown', async () => {
    await recordRunTimeline({
      ...base,
      triggerPayload: { entityType: 'ticket', entityId: 't1' },
    })
    expect(timeline.record).not.toHaveBeenCalled()
  })

  it('should record a plain completed summary', async () => {
    await recordRunTimeline(base)
    expect(timeline.record).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'COMMERCIAL_MOVE',
        action: 'workflow.run.completed',
        summary: 'Automação "Boas-vindas" concluída',
        entity: { type: 'LEAD', id: 'l1' },
      }),
    )
  })

  it('should include outcome and error on a failed run', async () => {
    await recordRunTimeline({
      ...base,
      status: 'FAILED',
      outcome: 'parou',
      error: 'timeout',
    })
    expect(timeline.record).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'CAMPAIGN_RECEIVED',
        summary: 'Automação "Boas-vindas" falhou: parou (timeout)',
      }),
    )
  })

  it('should label skipped and canceled runs', async () => {
    await recordRunTimeline({ ...base, status: 'SKIPPED' })
    await recordRunTimeline({ ...base, status: 'CANCELED' })
    const summaries = timeline.record.mock.calls.map((c) => c[0].summary)
    expect(summaries).toEqual([
      'Automação "Boas-vindas" sem efeito',
      'Automação "Boas-vindas" cancelada',
    ])
  })

  it('should log a warning with an Error cause', async () => {
    timeline.record.mockRejectedValue(new Error('db down'))
    await recordRunTimeline(base)
    expect(logger.warn).toHaveBeenCalledWith('crm_workflow.timeline_failed', {
      runId: 'r1',
      reason: 'db down',
    })
  })

  it('should log a warning with a non-Error cause', async () => {
    timeline.record.mockRejectedValue('nope')
    await recordRunTimeline(base)
    expect(logger.warn).toHaveBeenCalledWith('crm_workflow.timeline_failed', {
      runId: 'r1',
      reason: 'nope',
    })
  })
})
