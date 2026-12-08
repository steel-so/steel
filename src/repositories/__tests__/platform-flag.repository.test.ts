import { beforeEach, describe, expect, it, vi } from 'vitest'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { PlatformFlagRepository } from '../platform-flag.repository'

let counter = 0

// Not in the shared TRUNCATE list: feature flags have no FK to workspaces/users.
beforeEach(async () => {
  await prisma.featureFlag.deleteMany()
})

async function createFlag(
  overrides: Partial<{
    key: string
    name: string
    enabled: boolean
    betaEnabled: boolean
  }> = {},
) {
  counter += 1
  return expectOk(
    await PlatformFlagRepository.create({
      key: `flag-${counter}`,
      name: `Flag ${counter}`,
      description: null,
      enabled: false,
      betaEnabled: false,
      ...overrides,
    }),
  )
}

describe('PlatformFlagRepository', () => {
  describe('create() / findById() / findByKey()', () => {
    it('should create a flag with a zero workspace count', async () => {
      const flag = await createFlag({ key: 'alpha' })

      expect(flag.key).toBe('alpha')
      expect(flag._count.workspaces).toBe(0)
    })

    it('should find a flag by id and by key', async () => {
      const flag = await createFlag({ key: 'by-key' })

      const byId = expectOk(await PlatformFlagRepository.findById(flag.id))
      const byKey = expectOk(await PlatformFlagRepository.findByKey('by-key'))

      expect(byId?.id).toBe(flag.id)
      expect(byKey?.id).toBe(flag.id)
    })

    it('should return null for an unknown id or key', async () => {
      expect(expectOk(await PlatformFlagRepository.findById('nope'))).toBeNull()
      expect(
        expectOk(await PlatformFlagRepository.findByKey('nope')),
      ).toBeNull()
    })

    it('should return DATABASE_ERROR for a duplicate key', async () => {
      await createFlag({ key: 'dup' })

      const result = await PlatformFlagRepository.create({
        key: 'dup',
        name: 'Again',
        description: null,
        enabled: false,
        betaEnabled: false,
      })

      expectErr(result)
    })
  })

  describe('list()', () => {
    it('should order flags by key', async () => {
      await createFlag({ key: 'zeta' })
      await createFlag({ key: 'beta' })

      const result = expectOk(await PlatformFlagRepository.list())

      expect(result.map((f) => f.key)).toEqual(['beta', 'zeta'])
    })
  })

  describe('update()', () => {
    it('should update the given fields', async () => {
      const flag = await createFlag()

      const updated = expectOk(
        await PlatformFlagRepository.update(flag.id, {
          name: 'Renamed',
          enabled: true,
        }),
      )

      expect(updated.name).toBe('Renamed')
      expect(updated.enabled).toBe(true)
    })

    it('should return an error for an unknown id', async () => {
      expectErr(await PlatformFlagRepository.update('nope', { name: 'x' }))
    })
  })

  describe('delete()', () => {
    it('should delete the flag', async () => {
      const flag = await createFlag()

      expectOk(await PlatformFlagRepository.delete(flag.id))

      expect(
        expectOk(await PlatformFlagRepository.findById(flag.id)),
      ).toBeNull()
    })

    it('should return an error for an unknown id', async () => {
      expectErr(await PlatformFlagRepository.delete('nope'))
    })
  })

  describe('setGrant() / listGrantedWorkspaceIds()', () => {
    it('should grant idempotently and revoke', async () => {
      const flag = await createFlag()
      const workspace = await seedWorkspace()

      expectOk(
        await PlatformFlagRepository.setGrant(flag.id, workspace.id, true),
      )
      expectOk(
        await PlatformFlagRepository.setGrant(flag.id, workspace.id, true),
      )
      const granted = expectOk(
        await PlatformFlagRepository.listGrantedWorkspaceIds(flag.id),
      )
      const withCount = expectOk(await PlatformFlagRepository.findById(flag.id))

      expectOk(
        await PlatformFlagRepository.setGrant(flag.id, workspace.id, false),
      )
      const afterRevoke = expectOk(
        await PlatformFlagRepository.listGrantedWorkspaceIds(flag.id),
      )

      expect(granted).toEqual([workspace.id])
      expect(withCount?._count.workspaces).toBe(1)
      expect(afterRevoke).toEqual([])
    })

    it('should return an error when the workspace does not exist', async () => {
      const flag = await createFlag()

      expectErr(await PlatformFlagRepository.setGrant(flag.id, 'nope', true))
    })
  })

  describe('setWorkspaceBeta() / listWorkspaces()', () => {
    it('should toggle the beta flag of a workspace', async () => {
      const workspace = await seedWorkspace()

      const row = expectOk(
        await PlatformFlagRepository.setWorkspaceBeta(workspace.id, true),
      )

      expect(row.beta).toBe(true)
    })

    it('should return an error for an unknown workspace', async () => {
      expectErr(await PlatformFlagRepository.setWorkspaceBeta('nope', true))
    })

    it('should list beta workspaces first and filter by name or slug', async () => {
      const plain = await seedWorkspace({ name: 'Zz Plain' })
      const beta = await seedWorkspace({ name: 'Aa Beta' })
      await PlatformFlagRepository.setWorkspaceBeta(beta.id, true)

      const all = expectOk(await PlatformFlagRepository.listWorkspaces())
      const byName = expectOk(
        await PlatformFlagRepository.listWorkspaces('zz pla'),
      )
      const bySlug = expectOk(
        await PlatformFlagRepository.listWorkspaces(beta.slug.toUpperCase()),
      )

      expect(all.map((w) => w.id)).toEqual([beta.id, plain.id])
      expect(byName.map((w) => w.id)).toEqual([plain.id])
      expect(bySlug.map((w) => w.id)).toEqual([beta.id])
    })
  })

  describe('listActiveKeys()', () => {
    it('should return an empty list for an unknown workspace', async () => {
      await createFlag({ enabled: true })

      expect(
        expectOk(await PlatformFlagRepository.listActiveKeys('nope')),
      ).toEqual([])
    })

    it('should include global, granted and beta-enabled flags only when they apply', async () => {
      const workspace = await seedWorkspace()
      await createFlag({ key: 'a-global', enabled: true })
      const granted = await createFlag({ key: 'b-granted' })
      await createFlag({ key: 'c-beta', betaEnabled: true })
      await createFlag({ key: 'd-off' })
      await PlatformFlagRepository.setGrant(granted.id, workspace.id, true)

      const nonBeta = expectOk(
        await PlatformFlagRepository.listActiveKeys(workspace.id),
      )
      await PlatformFlagRepository.setWorkspaceBeta(workspace.id, true)
      const beta = expectOk(
        await PlatformFlagRepository.listActiveKeys(workspace.id),
      )

      expect(nonBeta).toEqual(['a-global', 'b-granted'])
      expect(beta).toEqual(['a-global', 'b-granted', 'c-beta'])
    })
  })

  describe('database errors', () => {
    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.featureFlag, 'findMany').mockRejectedValueOnce(
        new Error('db down'),
      )

      expectErr(await PlatformFlagRepository.list(), 'DATABASE_ERROR')
    })
  })
})
