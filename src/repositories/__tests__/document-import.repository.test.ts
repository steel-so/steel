import { describe, expect, it } from 'vitest'
import { seedDocumentImport } from '@/src/__tests__/factories/document-ai.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { createEmptyDocumentContent } from '@/src/lib/canvas-document/catalog'
import { prisma } from '@/src/lib/prisma'
import { DocumentImportRepository } from '../document-import.repository'

async function setup() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  return { workspace, user }
}

describe('DocumentImportRepository', () => {
  describe('findById()', () => {
    it('should scope the import to its workspace', async () => {
      const { workspace, user } = await setup()
      const other = await seedWorkspace()
      const seeded = await seedDocumentImport(workspace.id, user.id)

      const found = expectOk(
        await DocumentImportRepository.findById(seeded.id, workspace.id),
      )
      expect(found.id).toBe(seeded.id)
      expectErr(
        await DocumentImportRepository.findById(seeded.id, other.id),
        'DOCUMENT_IMPORT_NOT_FOUND',
      )
    })
  })

  describe('countActive()', () => {
    it("should count the user's queued and running imports", async () => {
      const { workspace, user } = await setup()
      const other = await seedUser()
      await seedDocumentImport(workspace.id, user.id)
      await seedDocumentImport(workspace.id, user.id, { status: 'RUNNING' })
      await seedDocumentImport(workspace.id, user.id, { status: 'READY' })
      await seedDocumentImport(workspace.id, other.id)

      const count = await DocumentImportRepository.countActive(
        workspace.id,
        user.id,
      )
      expect(expectOk(count)).toBe(2)
    })
  })

  describe('complete()', () => {
    it('should create the draft and its event, then close', async () => {
      const { workspace, user } = await setup()
      const seeded = await seedDocumentImport(workspace.id, user.id, {
        status: 'RUNNING',
      })

      const result = expectOk(
        await DocumentImportRepository.complete(
          seeded.id,
          {
            workspaceId: workspace.id,
            kind: 'PROPOSAL',
            title: 'Proposta importada',
            source: 'PDF_IMPORT',
            content: createEmptyDocumentContent(),
            theme: { primaryColor: '#123456' },
            settings: { layout: 'paged' },
            publicToken: `tok_${seeded.id}`,
            ownerId: user.id,
          },
          {
            progress: { step: 'done', message: 'Pronto', pct: 100 },
            costUsd: 0.05,
            model: 'anthropic:claude-sonnet-5',
          },
        ),
      )

      expect(result.document).toEqual(
        expect.objectContaining({
          workspaceId: workspace.id,
          status: 'DRAFT',
          kind: 'PROPOSAL',
          source: 'PDF_IMPORT',
          ownerId: user.id,
          createdById: user.id,
          theme: { primaryColor: '#123456' },
        }),
      )
      expect(result.import).toEqual(
        expect.objectContaining({
          status: 'READY',
          documentId: result.document.id,
          kind: 'PROPOSAL',
          error: null,
        }),
      )
      expect(result.import.finishedAt).toBeInstanceOf(Date)
      const events = await prisma.documentEvent.findMany({
        where: { documentId: result.document.id },
      })
      expect(events).toEqual([
        expect.objectContaining({
          type: 'CREATED',
          actorId: user.id,
          data: { source: 'PDF_IMPORT', importId: seeded.id },
        }),
      ])
    })

    it('should roll back when the import is gone', async () => {
      const { workspace, user } = await setup()

      expectErr(
        await DocumentImportRepository.complete(
          'missing',
          {
            workspaceId: workspace.id,
            kind: 'OTHER',
            title: 'X',
            source: 'AI_PROMPT',
            content: createEmptyDocumentContent(),
            theme: {},
            settings: {},
            publicToken: 'tok_rollback',
            ownerId: user.id,
          },
          { progress: {}, costUsd: 0, model: null },
        ),
        'DATABASE_ERROR',
      )
      expect(
        await prisma.document.count({ where: { workspaceId: workspace.id } }),
      ).toBe(0)
    })
  })
})
