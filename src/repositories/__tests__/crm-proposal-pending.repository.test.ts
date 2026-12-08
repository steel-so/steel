import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedDocument } from '@/src/__tests__/factories/document-backend.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmProposalPendingRepository } from '../crm-proposal-pending.repository'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('CrmProposalPendingRepository', () => {
  it('should list sent proposals with the workspace pending days, paginated by id', async () => {
    const [withSettings, withoutSettings, user] = await Promise.all([
      seedWorkspace(),
      seedWorkspace(),
      seedUser(),
    ])
    await prisma.crmSettings.create({
      data: { workspaceId: withSettings.id, proposalPendingDays: 7 },
    })
    const sentAt = new Date('2026-01-01T00:00:00Z')
    const a = await seedDocument(withSettings.id, user.id, {
      kind: 'PROPOSAL',
      status: 'SENT',
      sentAt,
    })
    const b = await seedDocument(withoutSettings.id, user.id, {
      kind: 'PROPOSAL',
      status: 'VIEWED',
      sentAt,
    })
    await seedDocument(withSettings.id, user.id, {
      kind: 'PROPOSAL',
      status: 'DRAFT',
    })
    await seedDocument(withSettings.id, user.id, {
      kind: 'PROPOSAL',
      status: 'SENT',
      sentAt: new Date('2026-06-01T00:00:00Z'),
    })
    await seedDocument(withSettings.id, user.id, {
      kind: 'PROPOSAL',
      status: 'SENT',
      sentAt,
      isTemplate: true,
    })

    const all = expectOk(
      await CrmProposalPendingRepository.listPending({
        sentBefore: new Date('2026-02-01T00:00:00Z'),
        take: 10,
      }),
    )
    expect(all.map((row) => row.id).sort()).toEqual([a.id, b.id].sort())
    const byId = new Map(all.map((row) => [row.id, row]))
    expect(byId.get(a.id)?.proposalPendingDays).toBe(7)
    expect(byId.get(b.id)?.proposalPendingDays).toBeNull()

    const [first] = all
    const next = expectOk(
      await CrmProposalPendingRepository.listPending({
        sentBefore: new Date('2026-02-01T00:00:00Z'),
        afterId: first?.id,
        take: 10,
      }),
    )
    expect(next).toHaveLength(1)
    expect(next[0]?.id).not.toBe(first?.id)
  })

  it('should return DATABASE_ERROR when the query throws', async () => {
    vi.spyOn(prisma.document, 'findMany').mockRejectedValueOnce(
      new Error('boom'),
    )
    expectErr(
      await CrmProposalPendingRepository.listPending({
        sentBefore: new Date(),
        take: 1,
      }),
      'DATABASE_ERROR',
    )
  })
})
