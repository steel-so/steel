import { describe, expect, it } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { seedWorkspaceModuleAccess } from '@/src/__tests__/factories/workspace-module-access.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { WorkspaceModuleAccessRepository } from '../workspace-module-access.repository'

describe('WorkspaceModuleAccessRepository', () => {
  describe('listByWorkspace()', () => {
    it('should list only the access rows of the given workspace', async () => {
      const [workspaceA, workspaceB, user] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
      ])
      await seedWorkspaceModuleAccess(workspaceA.id, user.id, {
        module: 'CRM',
      })
      await seedWorkspaceModuleAccess(workspaceA.id, user.id, {
        module: 'COMMUNICATION',
      })
      await seedWorkspaceModuleAccess(workspaceB.id, user.id, {
        module: 'CRM',
      })

      const result = await WorkspaceModuleAccessRepository.listByWorkspace(
        workspaceA.id,
      )

      const list = expectOk(result)
      expect(list).toHaveLength(2)
      expect(list.every((a) => a.workspaceId === workspaceA.id)).toBe(true)
    })
  })

  describe('upsert()', () => {
    it('should update the existing row for the same workspace/module pair', async () => {
      const [workspace, user, otherUser] = await Promise.all([
        seedWorkspace(),
        seedUser(),
        seedUser(),
      ])
      await seedWorkspaceModuleAccess(workspace.id, user.id, {
        module: 'CRM',
        enabled: true,
      })

      const result = await WorkspaceModuleAccessRepository.upsert(
        workspace.id,
        'CRM',
        false,
        otherUser.id,
      )

      const access = expectOk(result)
      expect(access.enabled).toBe(false)
      expect(access.grantedById).toBe(otherUser.id)

      const rows = await prisma.workspaceModuleAccess.findMany({
        where: { workspaceId: workspace.id },
      })
      expect(rows).toHaveLength(1)
    })
  })

  describe('isEnabled()', () => {
    it('should return true when access is granted and enabled', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      await seedWorkspaceModuleAccess(workspace.id, user.id, {
        module: 'COMMUNICATION',
        enabled: true,
      })

      const result = await WorkspaceModuleAccessRepository.isEnabled(
        workspace.id,
        'COMMUNICATION',
      )

      expect(expectOk(result)).toBe(true)
    })

    it('should return false when access was explicitly disabled', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      await seedWorkspaceModuleAccess(workspace.id, user.id, {
        module: 'COMMUNICATION',
        enabled: false,
      })

      const result = await WorkspaceModuleAccessRepository.isEnabled(
        workspace.id,
        'COMMUNICATION',
      )

      expect(expectOk(result)).toBe(false)
    })

    it('should return false for an enabled module of a suspended workspace', async () => {
      const [workspace, user] = await Promise.all([
        seedWorkspace({ status: 'SUSPENDED' }),
        seedUser(),
      ])
      await seedWorkspaceModuleAccess(workspace.id, user.id, {
        module: 'CRM',
        enabled: true,
      })

      const result = await WorkspaceModuleAccessRepository.isEnabled(
        workspace.id,
        'CRM',
      )

      expect(expectOk(result)).toBe(false)
    })

    it('should return false when no access row exists (opt-in default)', async () => {
      const workspace = await seedWorkspace()

      const result = await WorkspaceModuleAccessRepository.isEnabled(
        workspace.id,
        'COMMUNICATION',
      )

      expect(expectOk(result)).toBe(false)
    })
  })
})
