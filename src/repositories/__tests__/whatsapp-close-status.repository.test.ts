import { describe, expect, it } from 'vitest'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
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
})
