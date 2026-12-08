import type { Job } from 'bullmq'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/services/crm-proposal-pending.service', () => ({
  CrmProposalPendingService: { scan: vi.fn() },
}))
vi.mock('@/src/services/crm-notification.service', () => ({
  CrmNotificationService: { releaseDeferred: vi.fn() },
}))

import { CrmNotificationService } from '@/src/services/crm-notification.service'
import { CrmProposalPendingService } from '@/src/services/crm-proposal-pending.service'
import { CrmNotificationsJob } from '../queue/jobs'
import { processCrmNotifications } from '../queue/processors/crm-notifications'

const scan = vi.mocked(CrmProposalPendingService.scan)
const release = vi.mocked(CrmNotificationService.releaseDeferred)

const job = (name: string) => ({ name, id: 'j1' }) as unknown as Job

beforeEach(() => vi.clearAllMocks())

describe('processCrmNotifications', () => {
  it('should run the proposal-pending scan', async () => {
    scan.mockResolvedValue(ok({ pending: 2, notified: 2 }))

    await expect(
      processCrmNotifications(job(CrmNotificationsJob.ProposalPendingScan)),
    ).resolves.toEqual({ pending: 2, notified: 2 })
  })

  it('should throw when the scan cannot read the batch (BullMQ retries)', async () => {
    scan.mockResolvedValue(
      err({ code: 'DATABASE_ERROR' as const, message: 'down' }),
    )

    await expect(
      processCrmNotifications(job(CrmNotificationsJob.ProposalPendingScan)),
    ).rejects.toThrow('Failed to scan pending CRM proposals')
  })

  it('should release the notices held by the quiet hours', async () => {
    release.mockResolvedValue({ released: 3, digested: 1 })

    await expect(
      processCrmNotifications(job(CrmNotificationsJob.ReleaseDeferred)),
    ).resolves.toEqual({ released: 3, digested: 1 })
  })

  it('should reject an unknown job', async () => {
    await expect(processCrmNotifications(job('nope'))).rejects.toThrow(
      'Unknown crm-notifications job',
    )
  })
})
