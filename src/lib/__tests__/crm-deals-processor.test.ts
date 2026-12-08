import type { Job } from 'bullmq'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loggerMock: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  renewalTick: vi.fn(),
  inactivityTick: vi.fn(),
  customerRenewalTick: vi.fn(),
}))

vi.mock('@/src/services/crm-customer-record.service', () => ({
  CrmCustomerRecordService: { inactivityTick: mocks.inactivityTick },
}))
vi.mock('@/src/services/crm-customer-renewal.service', () => ({
  CrmCustomerRenewalService: { renewalTick: mocks.customerRenewalTick },
}))
vi.mock('@/lib/axiom/logger', () => ({ logger: mocks.loggerMock }))
vi.mock('@/src/services/crm-contract.service', () => ({
  CrmContractService: { renewalTick: mocks.renewalTick },
}))

import { CrmDealsJob, QueueName } from '@/src/lib/queue/jobs'
import { processCrmDeals } from '@/src/lib/queue/processors/crm-deals'
import {
  CrmCustomerInactivityCron,
  CrmDealsCron,
} from '@/src/lib/queue/retention'

function job(name: string, data: unknown = {}, id: string | null = 'job-1') {
  return { id: id ?? undefined, name, data } as unknown as Job
}

const tally = {
  workspaces: 2,
  expired: 1,
  rolled: 0,
  alerted: 3,
  renewalsCreated: 2,
  errors: 0,
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('processCrmDeals', () => {
  it('registers its own queue and runs daily', () => {
    expect(QueueName.CrmDeals).toBe('crm-deals')
    expect(CrmDealsCron).toBe('30 6 * * *')
  })

  it('runs the renewal scan and logs the tally', async () => {
    mocks.renewalTick.mockResolvedValue({ ok: true, value: tally })

    expect(await processCrmDeals(job(CrmDealsJob.RenewalScan))).toEqual(tally)
    expect(mocks.renewalTick).toHaveBeenCalledWith({ workspaceId: undefined })
    expect(mocks.loggerMock.info).toHaveBeenCalledWith(
      'queue.crm_deals.renewal_scan_completed',
      expect.objectContaining({ component: 'Worker', alerted: 3 }),
    )
  })

  it('runs the customer inactivity scan daily after the renewal scan', async () => {
    const inactivity = {
      workspaces: 2,
      inactivated: 3,
      reactivated: 1,
      errors: 0,
    }
    mocks.inactivityTick.mockResolvedValue({ ok: true, value: inactivity })

    expect(CrmCustomerInactivityCron).toBe('45 6 * * *')
    expect(
      await processCrmDeals(job(CrmDealsJob.CustomerInactivityScan)),
    ).toEqual(inactivity)
    expect(mocks.inactivityTick).toHaveBeenCalledWith({
      workspaceId: undefined,
    })
    expect(mocks.loggerMock.info).toHaveBeenCalledWith(
      'queue.crm_deals.customer_inactivity_completed',
      expect.objectContaining({ inactivated: 3, reactivated: 1 }),
    )
  })

  it('throws when the inactivity scan fails so BullMQ retries', async () => {
    mocks.inactivityTick.mockResolvedValue({
      ok: false,
      error: { code: 'DATABASE_ERROR', message: 'down' },
    })
    await expect(
      processCrmDeals(job(CrmDealsJob.CustomerInactivityScan)),
    ).rejects.toThrow('DATABASE_ERROR')
  })

  it('runs the customer renewal scan on its own job', async () => {
    const renewals = {
      workspaces: 1,
      opportunitiesCreated: 2,
      notified: 3,
      expired: 1,
      errors: 0,
    }
    mocks.customerRenewalTick.mockResolvedValue({ ok: true, value: renewals })

    expect(await processCrmDeals(job(CrmDealsJob.CustomerRenewalScan))).toEqual(
      renewals,
    )
    expect(mocks.customerRenewalTick).toHaveBeenCalledWith({
      workspaceId: undefined,
    })
    expect(mocks.renewalTick).not.toHaveBeenCalled()
  })

  it('scopes to one workspace when the payload asks', async () => {
    mocks.renewalTick.mockResolvedValue({ ok: true, value: tally })
    await processCrmDeals(job(CrmDealsJob.RenewalScan, { workspaceId: 'ws1' }))
    expect(mocks.renewalTick).toHaveBeenCalledWith({ workspaceId: 'ws1' })
  })

  it('tolerates a job without data', async () => {
    mocks.renewalTick.mockResolvedValue({ ok: true, value: tally })
    await processCrmDeals(job(CrmDealsJob.RenewalScan, undefined))
    expect(mocks.renewalTick).toHaveBeenCalledWith({ workspaceId: undefined })
  })

  it('throws when the scan fails so BullMQ retries', async () => {
    mocks.renewalTick.mockResolvedValue({
      ok: false,
      error: { code: 'DATABASE_ERROR', message: 'down' },
    })
    await expect(processCrmDeals(job(CrmDealsJob.RenewalScan))).rejects.toThrow(
      'DATABASE_ERROR',
    )
  })

  it('rejects an unknown job name', async () => {
    await expect(processCrmDeals(job('nope', {}, null))).rejects.toThrow(
      'Unknown crm-deals job: nope (id=unknown)',
    )
  })
})
