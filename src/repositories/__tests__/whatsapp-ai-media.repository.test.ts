import { describe, expect, it, vi } from 'vitest'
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
    it('should persist a media file', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])

      const media = expectOk(await seedMedia(workspace.id, user.id, 'catalogo'))

      expect(media.key).toBe('catalogo')
      expect(media.active).toBe(true)
    })

    it('should return CONFLICT for a duplicate key in the same workspace', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      await seedMedia(workspace.id, user.id, 'catalogo')

      const result = await seedMedia(workspace.id, user.id, 'catalogo')

      expectErr(result, 'CONFLICT')
    })

    it('should return DATABASE_ERROR for any other failure', async () => {
      vi.spyOn(prisma.whatsAppAiMedia, 'create').mockRejectedValueOnce(
        new Error('db down'),
      )

      const result = await seedMedia('w', 'u', 'x')

      expectErr(result, 'DATABASE_ERROR')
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

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.whatsAppAiMedia, 'findMany').mockRejectedValueOnce(
        new Error('db down'),
      )

      expectErr(
        await WhatsAppAiMediaRepository.listByWorkspace('w'),
        'DATABASE_ERROR',
      )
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

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.whatsAppAiMedia, 'findFirst').mockRejectedValueOnce(
        new Error('db down'),
      )

      expectErr(
        await WhatsAppAiMediaRepository.findById('i', 'w'),
        'DATABASE_ERROR',
      )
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

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.whatsAppAiMedia, 'updateMany').mockRejectedValueOnce(
        new Error('db down'),
      )

      expectErr(
        await WhatsAppAiMediaRepository.update('i', 'w', { active: true }),
        'DATABASE_ERROR',
      )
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

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.whatsAppAiMedia, 'deleteMany').mockRejectedValueOnce(
        new Error('db down'),
      )

      expectErr(
        await WhatsAppAiMediaRepository.delete('i', 'w'),
        'DATABASE_ERROR',
      )
    })
  })
})
