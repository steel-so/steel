import { describe, expect, it } from 'vitest'
import {
  seedProject,
  seedProjectMember,
} from '@/src/__tests__/factories/project.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ProjectRepository } from '../project.repository'

describe('ProjectRepository', () => {
  describe('listByWorkspace()', () => {
    it('should return public projects for non-privileged member', async () => {
      const [owner, member] = await Promise.all([seedUser(), seedUser()])
      const ws = await seedWorkspace()
      await seedProject(ws.id, owner.id, {
        slug: 'public-proj',
        isPublic: true,
      })
      await seedProject(ws.id, owner.id, {
        slug: 'private-proj',
        isPublic: false,
      })

      const result = await ProjectRepository.listByWorkspace(
        ws.id,
        member.id,
        false,
        { archived: false },
      )

      const list = expectOk(result)
      expect(list.map((p) => p.slug)).toContain('public-proj')
      expect(list.map((p) => p.slug)).not.toContain('private-proj')
    })

    it('should return all projects for privileged member', async () => {
      const user = await seedUser()
      const ws = await seedWorkspace()
      await seedProject(ws.id, user.id, { slug: 'public-proj', isPublic: true })
      await seedProject(ws.id, user.id, {
        slug: 'private-proj',
        isPublic: false,
      })

      const result = await ProjectRepository.listByWorkspace(
        ws.id,
        user.id,
        true,
        { archived: false },
      )

      const list = expectOk(result)
      expect(list).toHaveLength(2)
    })

    it('should include own private project even without privilege', async () => {
      const user = await seedUser()
      const ws = await seedWorkspace()
      await seedProject(ws.id, user.id, { slug: 'my-private', isPublic: false })

      const result = await ProjectRepository.listByWorkspace(
        ws.id,
        user.id,
        false,
        { archived: false },
      )

      const list = expectOk(result)
      expect(list.map((p) => p.slug)).toContain('my-private')
    })

    it('should return archived projects when archived=true', async () => {
      const user = await seedUser()
      const ws = await seedWorkspace()
      await seedProject(ws.id, user.id, { slug: 'active-proj' })
      await seedProject(ws.id, user.id, {
        slug: 'archived-proj',
        archivedAt: new Date(),
      })

      const result = await ProjectRepository.listByWorkspace(
        ws.id,
        user.id,
        true,
        { archived: true },
      )

      const list = expectOk(result)
      expect(list.map((p) => p.slug)).toContain('archived-proj')
      expect(list.map((p) => p.slug)).not.toContain('active-proj')
    })
  })

  describe('create()', () => {
    it('should presist project and auto-add lead as member', async () => {
      const user = await seedUser()
      const ws = await seedWorkspace()

      const result = await ProjectRepository.create({
        name: 'New Project',
        slug: 'new-proj',
        isPublic: false,
        leadId: user.id,
        workspaceId: ws.id,
      })

      const project = expectOk(result)
      expect(project.name).toBe('New Project')
      expect(project.leadId).toBe(user.id)

      const member = await seedProjectMember({
        userId: user.id,
        projectId: project.id,
      }).catch(() => null)
      // lead is already a member (P2002 conflict expected)
      expect(member).toBeNull()
    })

    it('should return PROJECT_SLUG_CONFLICT on duplicate workspace+slug', async () => {
      const user = await seedUser()
      const ws = await seedWorkspace()
      await seedProject(ws.id, user.id, { slug: 'dup-slug' })

      const result = await ProjectRepository.create({
        name: 'Duplicate',
        slug: 'dup-slug',
        isPublic: false,
        leadId: user.id,
        workspaceId: ws.id,
      })

      expectErr(result, 'PROJECT_SLUG_CONFLICT')
    })
  })

  describe('update()', () => {
    it('should return PROJECT_SLUG_CONFLICT when slug collides in the workspace', async () => {
      const user = await seedUser()
      const ws = await seedWorkspace()
      await seedProject(ws.id, user.id, { slug: 'taken' })
      const other = await seedProject(ws.id, user.id, { slug: 'free' })

      const result = await ProjectRepository.update(other.id, { slug: 'taken' })

      expectErr(result, 'PROJECT_SLUG_CONFLICT')
    })
  })
})
