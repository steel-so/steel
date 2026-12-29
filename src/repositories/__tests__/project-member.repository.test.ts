import { describe, it } from 'vitest'
import { seedMembership } from '@/src/__tests__/factories/membership.factory'
import {
  seedProject,
  seedProjectMember,
} from '@/src/__tests__/factories/project.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr } from '@/src/__tests__/helpers/result.helpers'
import { ProjectRepository } from '@/src/repositories/project.repository'

async function seedProjectWithLead() {
  const [lead, ws] = await Promise.all([
    seedUser({ email: `lead-${Date.now()}@example.com` }),
    seedWorkspace(),
  ])
  await seedMembership({ userId: lead.id, workspaceId: ws.id, role: 'OWNER' })
  const project = await seedProject(ws.id, lead.id)
  return { lead, ws, project }
}

describe('ProjectRepository - members', () => {
  describe('addMember()', () => {
    it('should return PROJECT_MEMBER_ALREADY_EXISTS on duplicate', async () => {
      const { project } = await seedProjectWithLead()
      const target = await seedUser({ email: 'dup@example.com' })
      await seedProjectMember({ userId: target.id, projectId: project.id })

      const result = await ProjectRepository.addMember(target.id, project.id)

      expectErr(result, 'PROJECT_MEMBER_ALREADY_EXISTS')
    })
  })

  describe('removeMember()', () => {
    it('should return PROJECT_MEMBER_NOT_FOUND when nothing was removed', async () => {
      const { project } = await seedProjectWithLead()

      const result = await ProjectRepository.removeMember('ghost', project.id)

      expectErr(result, 'PROJECT_MEMBER_NOT_FOUND')
    })
  })
})

describe('ProjectRepository members — database failures', () => {
  it('should return DATABASE_ERROR when adding a member to an unknown project', async () => {
    const user = await seedUser()
    expectErr(
      await ProjectRepository.addMember(user.id, 'missing'),
      'DATABASE_ERROR',
    )
  })
})
