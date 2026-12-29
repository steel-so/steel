import { describe, expect, it } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { WhatsAppAiMediaRepository } from '../whatsapp-ai-media.repository'

async function seedMedia(
  workspaceId: string,
  createdById: string,
  key: string,
  overrides: { active?: boolean } = {},
) {
  return WhatsAppAiMediaRepository.create({
    workspaceId,
    createdById,
    key,
    name: key,
    whenToSend: 'quando pedirem o catálogo',
    mediaUrl: `https://cdn.example.com/${key}.pdf`,
    mediaType: 'DOCUMENT',
    mimeType: 'application/pdf',
    fileName: `${key}.pdf`,
    sizeBytes: 1024,
    ...overrides,
  })
}

describe('WhatsAppAiMediaRepository', () => {
  describe('create()', () => {
    it('should return CONFLICT for a duplicate key in the same workspace', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      await seedMedia(workspace.id, user.id, 'catalogo')

      const result = await seedMedia(workspace.id, user.id, 'catalogo')

      expectErr(result, 'CONFLICT')
    })
  })

  describe('listByWorkspace()', () => {
    it('should list all files in creation order, or only the active ones', async () => {
      const [workspace, user, other] = await Promise.all([
        seedWorkspace(),
        seedUser(),
        seedWorkspace(),
      ])
      await seedMedia(workspace.id, user.id, 'primeiro')
      await seedMedia(workspace.id, user.id, 'inativo', { active: false })
      await seedMedia(other.id, user.id, 'alheio')

      const all = expectOk(
        await WhatsAppAiMediaRepository.listByWorkspace(workspace.id),
      )
      const active = expectOk(
        await WhatsAppAiMediaRepository.listByWorkspace(workspace.id, {
          onlyActive: true,
        }),
      )

      expect(all.map((m) => m.key)).toEqual(['primeiro', 'inativo'])
      expect(active.map((m) => m.key)).toEqual(['primeiro'])
    })
  })

  describe('findById()', () => {
    it('should find within the workspace and return null otherwise', async () => {
      const [workspace, user, other] = await Promise.all([
        seedWorkspace(),
        seedUser(),
        seedWorkspace(),
      ])
      const media = expectOk(await seedMedia(workspace.id, user.id, 'catalogo'))

      const found = expectOk(
        await WhatsAppAiMediaRepository.findById(media.id, workspace.id),
      )
      const foreign = expectOk(
        await WhatsAppAiMediaRepository.findById(media.id, other.id),
      )

      expect(found?.id).toBe(media.id)
      expect(foreign).toBeNull()
    })
  })

  describe('update()', () => {
    it('should update whenToSend and active', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const media = expectOk(await seedMedia(workspace.id, user.id, 'catalogo'))

      const updated = expectOk(
        await WhatsAppAiMediaRepository.update(media.id, workspace.id, {
          whenToSend: 'sempre',
          active: false,
        }),
      )

      expect(updated.whenToSend).toBe('sempre')
      expect(updated.active).toBe(false)
    })

    it('should return RESOURCE_NOT_FOUND for a file of another workspace', async () => {
      const [workspace, user, other] = await Promise.all([
        seedWorkspace(),
        seedUser(),
        seedWorkspace(),
      ])
      const media = expectOk(await seedMedia(workspace.id, user.id, 'catalogo'))

      const result = await WhatsAppAiMediaRepository.update(
        media.id,
        other.id,
        {
          active: false,
        },
      )

      expectErr(result, 'RESOURCE_NOT_FOUND')
    })
  })

  describe('delete()', () => {
    it('should delete only inside the workspace', async () => {
      const [workspace, user, other] = await Promise.all([
        seedWorkspace(),
        seedUser(),
        seedWorkspace(),
      ])
      const media = expectOk(await seedMedia(workspace.id, user.id, 'catalogo'))

      expectOk(await WhatsAppAiMediaRepository.delete(media.id, other.id))
      const stillThere = await prisma.whatsAppAiMedia.count()
      expectOk(await WhatsAppAiMediaRepository.delete(media.id, workspace.id))
      const gone = await prisma.whatsAppAiMedia.count()

      expect(stillThere).toBe(1)
      expect(gone).toBe(0)
    })
  })
})
