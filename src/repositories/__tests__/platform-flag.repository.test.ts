import { beforeEach, describe, expect, it } from 'vitest'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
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
  })

  describe('listActiveKeys()', () => {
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

    it('should return an empty list for an unknown workspace', async () => {
      await createFlag({ enabled: true })

      expect(
        expectOk(await PlatformFlagRepository.listActiveKeys('nope')),
      ).toEqual([])
    })
  })

  describe('setWorkspaceBeta() / listWorkspaces()', () => {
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
})
