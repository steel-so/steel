import type { Job } from 'bullmq'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { markIdleLeads, loggerMock } = vi.hoisted(() => ({
  markIdleLeads: vi.fn(),
  loggerMock: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

vi.mock('@/lib/axiom/logger', () => ({ logger: loggerMock }))
vi.mock('@/src/services/crm-lead-signal.service', () => ({
  CrmLeadSignalService: { markIdleLeads },
}))

import { processCrmLeadInactivity } from '@/src/lib/queue/processors/crm-lead-inactivity'

const job = (name: string, id?: string) =>
  ({ id, name, data: {} }) as unknown as Job

describe('processCrmLeadInactivity', () => {
  beforeEach(() => vi.clearAllMocks())

  it('marks idle leads and returns the tick result', async () => {
    markIdleLeads.mockResolvedValue({
      ok: true,
      value: { candidates: 3, marked: 2 },
    })
    const result = await processCrmLeadInactivity(job('run-tick', 'j1'))
    expect(result).toEqual({ candidates: 3, marked: 2 })
    expect(markIdleLeads).toHaveBeenCalledWith(expect.any(Date), 30, 500)
    expect(loggerMock.info).toHaveBeenCalledWith(
      'queue.crm_lead_inactivity.tick_completed',
      expect.objectContaining({ jobId: 'j1', candidates: 3, marked: 2 }),
    )
  })

  it('throws when the batch fails so BullMQ retries', async () => {
    markIdleLeads.mockResolvedValue({
      ok: false,
      error: { code: 'INTERNAL', message: 'db down' },
    })
    await expect(processCrmLeadInactivity(job('run-tick'))).rejects.toThrow(
      /Failed to mark idle CRM leads: INTERNAL \(db down\)/,
    )
  })

  it('rejects unknown job names', async () => {
    await expect(processCrmLeadInactivity(job('other', 'x'))).rejects.toThrow(
      /Unknown crm-lead-inactivity job: other \(id=x\)/,
    )
    await expect(processCrmLeadInactivity(job('other'))).rejects.toThrow(
      /id=unknown/,
    )
  })
})
