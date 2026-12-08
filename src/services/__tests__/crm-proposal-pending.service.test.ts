import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-proposal-pending.repository')
vi.mock('../crm-notification.service', () => ({
  CrmNotificationService: { notify: vi.fn() },
}))

import { CrmProposalPendingRepository } from '@/src/repositories/crm-proposal-pending.repository'
import { CrmNotificationService } from '../crm-notification.service'
import { CrmProposalPendingService } from '../crm-proposal-pending.service'

const repo = vi.mocked(CrmProposalPendingRepository)
const notify = vi.mocked(CrmNotificationService.notify)

const NOW = new Date('2026-12-08T12:00:00.000Z')
const daysAgo = (days: number) =>
  new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000)

function candidate(
  id: string,
  sentDaysAgo: number,
  proposalPendingDays: number | null = null,
) {
  return {
    id,
    workspaceId: 'ws1',
    title: `Proposta ${id}`,
    ownerId: 'u1',
    status: 'SENT' as const,
    sentAt: daysAgo(sentDaysAgo),
    proposalPendingDays,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  notify.mockResolvedValue({
    delivered: 1,
    deferred: 0,
    digested: 0,
    deduped: 0,
    skipped: 0,
  })
})

describe('CrmProposalPendingService.scan', () => {
  it('should notify the owner of a proposal pending past the default 3 days', async () => {
    repo.listPending.mockResolvedValue(ok([candidate('d1', 4)]))

    const result = expectOk(await CrmProposalPendingService.scan(NOW))

    expect(result).toEqual({ pending: 1, notified: 1 })
    expect(notify).toHaveBeenCalledWith(
      'PROPOSAL_PENDING',
      {
        workspaceId: 'ws1',
        documentId: 'd1',
        title: 'Proposta d1',
        ownerId: 'u1',
        reason: 'NO_ANSWER',
        days: 4,
      },
      { now: NOW },
    )
  })

  it('should leave alone a proposal younger than the threshold', async () => {
    repo.listPending.mockResolvedValue(ok([candidate('d1', 2)]))

    const result = expectOk(await CrmProposalPendingService.scan(NOW))

    expect(result).toEqual({ pending: 0, notified: 0 })
    expect(notify).not.toHaveBeenCalled()
  })

  it('should use the workspace threshold instead of the default', async () => {
    repo.listPending.mockResolvedValue(
      ok([candidate('young', 4, 7), candidate('old', 8, 7)]),
    )

    const result = expectOk(await CrmProposalPendingService.scan(NOW))

    expect(result.pending).toBe(1)
    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify.mock.calls[0][1]).toMatchObject({ documentId: 'old' })
  })

  it('should be idempotent: a deduped re-run reports no new notices', async () => {
    repo.listPending.mockResolvedValue(ok([candidate('d1', 5)]))
    notify.mockResolvedValue({
      delivered: 0,
      deferred: 0,
      digested: 0,
      deduped: 1,
      skipped: 0,
    })

    const result = expectOk(await CrmProposalPendingService.scan(NOW))

    expect(result).toEqual({ pending: 1, notified: 0 })
  })

  it('should ask only for proposals sent at least one day ago', async () => {
    repo.listPending.mockResolvedValue(ok([]))

    await CrmProposalPendingService.scan(NOW)

    expect(repo.listPending).toHaveBeenCalledWith(
      expect.objectContaining({ sentBefore: daysAgo(1), afterId: undefined }),
    )
  })

  it('should page through the candidates by id', async () => {
    const full = Array.from({ length: 500 }, (_, i) =>
      candidate(`d${String(i).padStart(3, '0')}`, 5),
    )
    repo.listPending
      .mockResolvedValueOnce(ok(full))
      .mockResolvedValueOnce(ok([candidate('d999', 5)]))

    const result = expectOk(await CrmProposalPendingService.scan(NOW))

    expect(repo.listPending).toHaveBeenCalledTimes(2)
    expect(repo.listPending.mock.calls[1][0]).toMatchObject({
      afterId: 'd499',
    })
    expect(result.pending).toBe(501)
  })

  it('should surface a read failure so the job retries', async () => {
    repo.listPending.mockResolvedValue(
      err({ code: 'DATABASE_ERROR' as const, message: 'down' }),
    )

    expectErr(await CrmProposalPendingService.scan(NOW), 'DATABASE_ERROR')
  })
})
