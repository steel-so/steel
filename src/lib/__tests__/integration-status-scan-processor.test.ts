import type { Job } from 'bullmq'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { scan, loggerMock } = vi.hoisted(() => ({
  scan: vi.fn(),
  loggerMock: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

vi.mock('@/lib/axiom/logger', () => ({ logger: loggerMock }))
vi.mock('@/src/services/integration-alerts.service', () => ({
  IntegrationAlertsService: { scan },
}))

import { processIntegrationStatusScan } from '@/src/lib/queue/processors/integration-status-scan'

const job = (name: string, id?: string) =>
  ({ id, name, data: {} }) as unknown as Job

describe('processIntegrationStatusScan', () => {
  beforeEach(() => vi.clearAllMocks())

  it('scans and returns the counters', async () => {
    const value = { workspaces: 4, notified: 1, cleared: 2 }
    scan.mockResolvedValue({ ok: true, value })
    expect(await processIntegrationStatusScan(job('run-tick', 'j'))).toEqual(
      value,
    )
    expect(loggerMock.info).toHaveBeenCalledWith(
      'queue.integration_status_scan.tick_completed',
      expect.objectContaining({ jobId: 'j', workspaces: 4 }),
    )
  })

  it('throws when the scan fails', async () => {
    scan.mockResolvedValue({
      ok: false,
      error: { code: 'INTERNAL', message: 'boom' },
    })
    await expect(processIntegrationStatusScan(job('run-tick'))).rejects.toThrow(
      /Failed to scan integrations: INTERNAL \(boom\)/,
    )
  })

  it('rejects unknown job names', async () => {
    await expect(processIntegrationStatusScan(job('zzz', 'q'))).rejects.toThrow(
      /Unknown integration-status-scan job: zzz \(id=q\)/,
    )
    await expect(processIntegrationStatusScan(job('zzz'))).rejects.toThrow(
      /id=unknown/,
    )
  })
})
