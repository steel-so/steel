import type { Job } from 'bullmq'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loggerMock: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  scanNoResponse: vi.fn(),
  scanContractExpiry: vi.fn(),
  pruneDeliveries: vi.fn(),
}))

vi.mock('@/lib/axiom/logger', () => ({ logger: mocks.loggerMock }))
vi.mock('@/src/services/crm-workflow-trigger-scan.service', () => ({
  CrmWorkflowTriggerScanService: {
    scanNoResponse: mocks.scanNoResponse,
    scanContractExpiry: mocks.scanContractExpiry,
    pruneDeliveries: mocks.pruneDeliveries,
  },
}))

import { CrmWorkflowTriggersJob, QueueName } from '@/src/lib/queue/jobs'
import { processCrmWorkflowTriggers } from '@/src/lib/queue/processors/crm-workflow-triggers'
import {
  CrmWorkflowContractExpiryCron,
  CrmWorkflowNoResponseCron,
} from '@/src/lib/queue/retention'

function job(name: string): Job {
  return { id: 'job-1', name, data: {} } as unknown as Job
}

const tally = { workflows: 1, candidates: 2, started: 2 }

beforeEach(() => {
  mocks.scanNoResponse.mockResolvedValue({ ok: true, value: tally })
  mocks.scanContractExpiry.mockResolvedValue({ ok: true, value: tally })
  mocks.pruneDeliveries.mockResolvedValue({ ok: true, value: 4 })
})

describe('processCrmWorkflowTriggers', () => {
  it('registers its own queue and schedules', () => {
    expect(QueueName.CrmWorkflowTriggers).toBe('crm-workflow-triggers')
    expect(CrmWorkflowNoResponseCron).toBe('*/15 * * * *')
    expect(CrmWorkflowContractExpiryCron).toBe('45 6 * * *')
  })

  it('runs the no-response scan and logs the tally', async () => {
    const result = await processCrmWorkflowTriggers(
      job(CrmWorkflowTriggersJob.NoResponseScan),
    )

    expect(result).toEqual(tally)
    expect(mocks.scanNoResponse).toHaveBeenCalledWith(expect.any(Date))
    expect(mocks.loggerMock.info).toHaveBeenCalledWith(
      'queue.crm_workflow_triggers.no_response_completed',
      expect.objectContaining({ jobId: 'job-1', started: 2 }),
    )
  })

  it('runs the contract scan and prunes the old claims after it', async () => {
    const result = await processCrmWorkflowTriggers(
      job(CrmWorkflowTriggersJob.ContractExpiryScan),
    )

    expect(result).toEqual(tally)
    expect(mocks.pruneDeliveries).toHaveBeenCalledTimes(1)
    expect(mocks.loggerMock.info).toHaveBeenCalledWith(
      'queue.crm_workflow_triggers.contract_expiry_completed',
      expect.objectContaining({ pruned: 4 }),
    )
  })

  it('does not fail the contract scan when the prune fails', async () => {
    mocks.pruneDeliveries.mockResolvedValue({
      ok: false,
      error: { code: 'DATABASE_ERROR', message: 'x' },
    })

    await expect(
      processCrmWorkflowTriggers(
        job(CrmWorkflowTriggersJob.ContractExpiryScan),
      ),
    ).resolves.toEqual(tally)
    expect(mocks.loggerMock.info).toHaveBeenCalledWith(
      'queue.crm_workflow_triggers.contract_expiry_completed',
      expect.objectContaining({ pruned: null }),
    )
  })

  it('throws on a failed scan so BullMQ retries (claims keep it idempotent)', async () => {
    mocks.scanNoResponse.mockResolvedValue({
      ok: false,
      error: { code: 'DATABASE_ERROR', message: 'boom' },
    })
    await expect(
      processCrmWorkflowTriggers(job(CrmWorkflowTriggersJob.NoResponseScan)),
    ).rejects.toThrow(/no-response failed/)

    mocks.scanContractExpiry.mockResolvedValue({
      ok: false,
      error: { code: 'DATABASE_ERROR', message: 'boom' },
    })
    await expect(
      processCrmWorkflowTriggers(
        job(CrmWorkflowTriggersJob.ContractExpiryScan),
      ),
    ).rejects.toThrow(/contract expiry failed/)
  })

  it('rejects an unknown job', async () => {
    await expect(processCrmWorkflowTriggers(job('nope'))).rejects.toThrow(
      /Unknown crm-workflow-triggers job: nope/,
    )
  })
})
