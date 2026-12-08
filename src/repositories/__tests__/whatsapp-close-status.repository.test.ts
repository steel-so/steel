import { describe, expect, it, vi } from 'vitest'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { WhatsAppCloseStatusRepository } from '../whatsapp-close-status.repository'

describe('WhatsAppCloseStatusRepository', () => {
  describe('create() / listActive()', () => {
    it('should list active statuses by position and exclude archived and other workspaces', async () => {
      const workspace = await seedWorkspace()
      const other = await seedWorkspace()
      await WhatsAppCloseStatusRepository.create({
        workspaceId: workspace.id,
        label: 'Segundo',
        outcome: 'FAILURE',
        position: 2,
      })
      await WhatsAppCloseStatusRepository.create({
        workspaceId: workspace.id,
        label: 'Primeiro',
        outcome: 'SUCCESS',
        position: 1,
      })
      await WhatsAppCloseStatusRepository.create({
        workspaceId: workspace.id,
        label: 'Arquivado',
        outcome: 'SUCCESS',
        position: 0,
        archivedAt: new Date(),
      })
      await WhatsAppCloseStatusRepository.create({
        workspaceId: other.id,
        label: 'Outro',
        outcome: 'SUCCESS',
      })

      const result = expectOk(
        await WhatsAppCloseStatusRepository.listActive(workspace.id),
      )

      expect(result.map((s) => s.label)).toEqual(['Primeiro', 'Segundo'])
    })

    it('should return an empty list for a workspace without statuses', async () => {
      const workspace = await seedWorkspace()

      expect(
        expectOk(await WhatsAppCloseStatusRepository.listActive(workspace.id)),
      ).toEqual([])
    })
  })

  describe('findActiveById()', () => {
    it('should find an active status of the workspace', async () => {
      const workspace = await seedWorkspace()
      const created = expectOk(
        await WhatsAppCloseStatusRepository.create({
          workspaceId: workspace.id,
          label: 'Venda',
          outcome: 'SUCCESS',
        }),
      )

      const found = expectOk(
        await WhatsAppCloseStatusRepository.findActiveById(
          created.id,
          workspace.id,
        ),
      )

      expect(found?.id).toBe(created.id)
    })

    it('should return null for archived, foreign or unknown statuses', async () => {
      const workspace = await seedWorkspace()
      const other = await seedWorkspace()
      const archived = expectOk(
        await WhatsAppCloseStatusRepository.create({
          workspaceId: workspace.id,
          label: 'Velho',
          outcome: 'FAILURE',
          archivedAt: new Date(),
        }),
      )
      const active = expectOk(
        await WhatsAppCloseStatusRepository.create({
          workspaceId: workspace.id,
          label: 'Ativo',
          outcome: 'SUCCESS',
        }),
      )

      expect(
        expectOk(
          await WhatsAppCloseStatusRepository.findActiveById(
            archived.id,
            workspace.id,
          ),
        ),
      ).toBeNull()
      expect(
        expectOk(
          await WhatsAppCloseStatusRepository.findActiveById(
            active.id,
            other.id,
          ),
        ),
      ).toBeNull()
      expect(
        expectOk(
          await WhatsAppCloseStatusRepository.findActiveById(
            'nope',
            workspace.id,
          ),
        ),
      ).toBeNull()
    })
  })

  describe('update()', () => {
    it('should update the label and archive the status', async () => {
      const workspace = await seedWorkspace()
      const created = expectOk(
        await WhatsAppCloseStatusRepository.create({
          workspaceId: workspace.id,
          label: 'Antes',
          outcome: 'SUCCESS',
        }),
      )
      const archivedAt = new Date()

      const updated = expectOk(
        await WhatsAppCloseStatusRepository.update(created.id, {
          label: 'Depois',
          archivedAt,
        }),
      )

      expect(updated.label).toBe('Depois')
      expect(updated.archivedAt).toEqual(archivedAt)
    })

    it('should return an error for an unknown id', async () => {
      expectErr(
        await WhatsAppCloseStatusRepository.update('nope', { label: 'x' }),
        'DATABASE_ERROR',
      )
    })
  })

  describe('database errors', () => {
    it('should return DATABASE_ERROR when the database fails', async () => {
      const fail = new Error('db down')
      vi.spyOn(prisma.whatsAppCloseStatus, 'findMany').mockRejectedValueOnce(
        fail,
      )
      vi.spyOn(prisma.whatsAppCloseStatus, 'findFirst').mockRejectedValueOnce(
        fail,
      )
      vi.spyOn(prisma.whatsAppCloseStatus, 'create').mockRejectedValueOnce(fail)

      expectErr(
        await WhatsAppCloseStatusRepository.listActive('w'),
        'DATABASE_ERROR',
      )
      expectErr(
        await WhatsAppCloseStatusRepository.findActiveById('i', 'w'),
        'DATABASE_ERROR',
      )
      expectErr(
        await WhatsAppCloseStatusRepository.create({
          workspaceId: 'w',
          label: 'x',
          outcome: 'SUCCESS',
        }),
        'DATABASE_ERROR',
      )
    })
  })
})
