import { describe, expect, it } from 'vitest'
import { seedCrmCompetitor } from '@/src/__tests__/factories/crm-competitor.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmCompetitorRepository } from '../crm-competitor.repository'

describe('CrmCompetitorRepository', () => {
  describe('listByWorkspace()', () => {
    it('should exclude soft-deleted competitors', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const kept = await seedCrmCompetitor(workspace.id, user.id)
      await seedCrmCompetitor(workspace.id, user.id, { deletedAt: new Date() })

      const list = expectOk(
        await CrmCompetitorRepository.listByWorkspace(workspace.id),
      )
      expect(list.map((c) => c.id)).toEqual([kept.id])
    })
  })

  describe('listSyncable()', () => {
    it('should only include Instagram/YouTube competitors, excluding soft-deleted ones', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const ig = await seedCrmCompetitor(workspace.id, user.id, {
        platform: 'INSTAGRAM',
      })
      await seedCrmCompetitor(workspace.id, user.id, {
        platform: 'FACEBOOK',
      })
      await seedCrmCompetitor(workspace.id, user.id, {
        platform: 'YOUTUBE',
        deletedAt: new Date(),
      })

      const list = expectOk(await CrmCompetitorRepository.listSyncable())
      const ids = list.map((c) => c.id)
      expect(ids).toContain(ig.id)
      expect(ids).toHaveLength(1)
    })
  })

  describe('createSnapshot() / listSnapshotsSince()', () => {
    it('should record and list snapshots in chronological order', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const competitor = await seedCrmCompetitor(workspace.id, user.id)

      await CrmCompetitorRepository.createSnapshot(competitor.id, {
        followersCount: 1000,
      })
      await CrmCompetitorRepository.createSnapshot(competitor.id, {
        followersCount: 1050,
        postsCount: 12,
      })

      const snapshots = expectOk(
        await CrmCompetitorRepository.listSnapshotsSince(
          competitor.id,
          new Date(Date.now() - 60_000),
        ),
      )
      expect(snapshots.map((s) => s.followersCount)).toEqual([1000, 1050])
    })
  })

  describe('findById() / create() / update()', () => {
    it('should create, find (workspace-scoped) and update a competitor', async () => {
      const [workspace, other, user] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
      ])

      const created = expectOk(
        await CrmCompetitorRepository.create({
          workspaceId: workspace.id,
          createdById: user.id,
          platform: 'YOUTUBE',
          handle: '@rival',
          followersCount: 10,
          notes: 'Monitorar',
        }),
      )
      expect(created.platform).toBe('YOUTUBE')

      expect(
        expectOk(
          await CrmCompetitorRepository.findById(created.id, workspace.id),
        ).handle,
      ).toBe('@rival')
      expectErr(
        await CrmCompetitorRepository.findById(created.id, other.id),
        'RESOURCE_NOT_FOUND',
      )

      const updated = expectOk(
        await CrmCompetitorRepository.update(created.id, {
          updatedById: user.id,
          handle: '@rival2',
          notes: null,
        }),
      )
      expect(updated.handle).toBe('@rival2')
      expect(updated.notes).toBeNull()
      expect(updated.updatedById).toBe(user.id)
    })

    it('should not find a soft-deleted competitor', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const deleted = await seedCrmCompetitor(workspace.id, user.id, {
        deletedAt: new Date(),
      })
      expectErr(
        await CrmCompetitorRepository.findById(deleted.id, workspace.id),
        'RESOURCE_NOT_FOUND',
      )
    })
  })

  describe('listSyncable() scoped', () => {
    it('should restrict to the given workspace', async () => {
      const [workspace, other, user] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
      ])
      const mine = await seedCrmCompetitor(workspace.id, user.id, {
        platform: 'YOUTUBE',
      })
      await seedCrmCompetitor(other.id, user.id, { platform: 'INSTAGRAM' })

      const list = expectOk(
        await CrmCompetitorRepository.listSyncable(workspace.id),
      )
      expect(list.map((c) => c.id)).toEqual([mine.id])
    })
  })

  describe('reorder() isolation', () => {
    it('should ignore ids from another workspace', async () => {
      const [workspace, other, user] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
      ])
      const foreign = await seedCrmCompetitor(other.id, user.id)

      expectOk(
        await CrmCompetitorRepository.reorder(workspace.id, [foreign.id]),
      )
      const stored = await prisma.crmTrackedCompetitor.findUniqueOrThrow({
        where: { id: foreign.id },
      })
      expect(stored.position).toBe(foreign.position)
    })
  })
})

describe('CrmCompetitorRepository positions', () => {
  it('should update positions across the workspace', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    const a = await seedCrmCompetitor(workspace.id, user.id)
    const b = await seedCrmCompetitor(workspace.id, user.id)

    expectOk(await CrmCompetitorRepository.reorder(workspace.id, [b.id, a.id]))

    const list = expectOk(
      await CrmCompetitorRepository.listByWorkspace(workspace.id),
    )
    expect(list.map((c) => c.id)).toEqual([b.id, a.id])
  })
})
