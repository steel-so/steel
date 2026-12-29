import { describe, expect, it } from 'vitest'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { WhatsAppSlaPolicyRepository } from '../whatsapp-sla-policy.repository'

async function seedTeam(workspaceId: string, name: string) {
  return prisma.whatsAppTeam.create({ data: { workspaceId, name } })
}

describe('WhatsAppSlaPolicyRepository', () => {
  describe('create() and findById()', () => {
    it('should not find a policy of another workspace', async () => {
      const [a, b] = await Promise.all([seedWorkspace(), seedWorkspace()])
      const created = expectOk(
        await WhatsAppSlaPolicyRepository.create({ workspaceId: a.id }),
      )
      expect(
        expectOk(await WhatsAppSlaPolicyRepository.findById(created.id, b.id)),
      ).toBeNull()
    })

    it('should allow only one default policy per workspace', async () => {
      const workspace = await seedWorkspace()
      expectOk(
        await WhatsAppSlaPolicyRepository.create({ workspaceId: workspace.id }),
      )
      const duplicate = await WhatsAppSlaPolicyRepository.create({
        workspaceId: workspace.id,
      })
      expect(duplicate.ok).toBe(false)
    })

    it('should allow only one override per team', async () => {
      const workspace = await seedWorkspace()
      const team = await seedTeam(workspace.id, 'Vendas')
      expectOk(
        await WhatsAppSlaPolicyRepository.create({
          workspaceId: workspace.id,
          teamId: team.id,
        }),
      )
      const duplicate = await WhatsAppSlaPolicyRepository.create({
        workspaceId: workspace.id,
        teamId: team.id,
      })
      expect(duplicate.ok).toBe(false)
    })
  })

  describe('findByScope() and resolveForTeam()', () => {
    it('should prefer the team override and fall back to the default', async () => {
      const workspace = await seedWorkspace()
      const [withOverride, without] = await Promise.all([
        seedTeam(workspace.id, 'Vendas'),
        seedTeam(workspace.id, 'Suporte'),
      ])
      const def = expectOk(
        await WhatsAppSlaPolicyRepository.create({ workspaceId: workspace.id }),
      )
      const override = expectOk(
        await WhatsAppSlaPolicyRepository.create({
          workspaceId: workspace.id,
          teamId: withOverride.id,
        }),
      )

      const resolve = async (teamId: string | null) =>
        expectOk(
          await WhatsAppSlaPolicyRepository.resolveForTeam(
            workspace.id,
            teamId,
          ),
        )?.id

      expect(await resolve(withOverride.id)).toBe(override.id)
      expect(await resolve(without.id)).toBe(def.id)
      expect(await resolve(null)).toBe(def.id)
    })
  })
})
