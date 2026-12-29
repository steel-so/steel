import { describe, expect, it } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { seedWorkspaceConnection } from '@/src/__tests__/factories/workspace-connection.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { WorkspaceConnectionRepository } from '../workspace-connection.repository'

describe('WorkspaceConnectionRepository', () => {
  describe('listByWorkspace()', () => {
    it('should not list connections belonging to other workspaces', async () => {
      const [a, b, user] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
      ])
      await seedWorkspaceConnection(a.id, user.id, { module: 'CRM' })
      await seedWorkspaceConnection(b.id, user.id, { module: 'CRM' })

      const result = await WorkspaceConnectionRepository.listByWorkspace(a.id)

      const list = expectOk(result)
      expect(list).toHaveLength(1)
      expect(list[0].workspaceId).toBe(a.id)
    })
  })

  describe('upsert()', () => {
    it('should replace the existing connection for the same workspace+module', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const original = await seedWorkspaceConnection(workspace.id, user.id, {
        module: 'CRM',
        host: 'old-host.example.com',
      })

      const result = await WorkspaceConnectionRepository.upsert({
        workspaceId: workspace.id,
        module: 'CRM',
        host: 'new-host.example.com',
        port: 5432,
        username: 'app_user',
        encryptedPassword: 'enc:secret',
        database: 'crm_db',
        sslEnabled: true,
        createdById: user.id,
      })

      const connection = expectOk(result)
      expect(connection.id).toBe(original.id)
      expect(connection.host).toBe('new-host.example.com')

      const listed = expectOk(
        await WorkspaceConnectionRepository.listByWorkspace(workspace.id),
      )
      expect(listed).toHaveLength(1)
    })
  })
})
