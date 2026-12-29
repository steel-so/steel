import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedCrmHookVaultItem } from '@/src/__tests__/factories/crm-hook-vault.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmHookVaultRepository } from '../crm-hook-vault.repository'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('CrmHookVaultRepository', () => {
  describe('create() / update() / findById()', () => {
    it('should create, update and find an item scoped to its workspace', async () => {
      const [workspace, other, user] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
      ])

      const created = expectOk(
        await CrmHookVaultRepository.create({
          workspaceId: workspace.id,
          createdById: user.id,
          text: 'Você sabia que...',
          platform: 'INSTAGRAM',
          notes: 'gancho de curiosidade',
        }),
      )
      expect(created).toMatchObject({
        text: 'Você sabia que...',
        platform: 'INSTAGRAM',
        usageCount: 0,
      })

      const updated = expectOk(
        await CrmHookVaultRepository.update(created.id, {
          updatedById: user.id,
          text: 'Pare de rolar!',
          platform: null,
          usageCount: 3,
          notes: null,
        }),
      )
      expect(updated).toMatchObject({
        text: 'Pare de rolar!',
        platform: null,
        usageCount: 3,
        notes: null,
        updatedById: user.id,
      })

      expect(
        expectOk(
          await CrmHookVaultRepository.findById(created.id, workspace.id),
        ).text,
      ).toBe('Pare de rolar!')
      expectErr(
        await CrmHookVaultRepository.findById(created.id, other.id),
        'RESOURCE_NOT_FOUND',
      )
    })
  })

  describe('listByWorkspace()', () => {
    it('should exclude soft-deleted items', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const kept = await seedCrmHookVaultItem(workspace.id, user.id)
      await seedCrmHookVaultItem(workspace.id, user.id, {
        deletedAt: new Date(),
      })

      const list = expectOk(
        await CrmHookVaultRepository.listByWorkspace(workspace.id),
      )
      expect(list.map((i) => i.id)).toEqual([kept.id])
    })
  })

  describe('reorder() isolation', () => {
    it('should ignore ids from another workspace', async () => {
      const [workspace, other, user] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
      ])
      const foreign = await seedCrmHookVaultItem(other.id, user.id)

      expectOk(await CrmHookVaultRepository.reorder(workspace.id, [foreign.id]))

      const stored = await prisma.crmHookVaultItem.findUniqueOrThrow({
        where: { id: foreign.id },
      })
      expect(stored.position).toBe(foreign.position)
    })
  })
})

describe('CrmHookVaultRepository positions', () => {
  it('should update positions across the workspace', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    const a = await seedCrmHookVaultItem(workspace.id, user.id)
    const b = await seedCrmHookVaultItem(workspace.id, user.id)

    expectOk(await CrmHookVaultRepository.reorder(workspace.id, [b.id, a.id]))

    const list = expectOk(
      await CrmHookVaultRepository.listByWorkspace(workspace.id),
    )
    expect(list.map((i) => i.id)).toEqual([b.id, a.id])
  })
})
