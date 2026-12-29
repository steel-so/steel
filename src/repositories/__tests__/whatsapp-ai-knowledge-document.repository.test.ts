import { describe, expect, it } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWhatsAppAiKnowledgeDocument } from '@/src/__tests__/factories/whatsapp-ai-knowledge-document.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { WhatsAppAiKnowledgeDocumentRepository } from '../whatsapp-ai-knowledge-document.repository'

describe('WhatsAppAiKnowledgeDocumentRepository', () => {
  describe('listByWorkspace()', () => {
    it('should list only documents of the given workspace, newest first', async () => {
      const [workspaceA, workspaceB, user] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
      ])
      const a = await seedWhatsAppAiKnowledgeDocument(workspaceA.id, user.id, {
        filename: 'a.pdf',
      })
      await new Promise((resolve) => setTimeout(resolve, 5))
      const b = await seedWhatsAppAiKnowledgeDocument(workspaceA.id, user.id, {
        filename: 'b.pdf',
      })
      await seedWhatsAppAiKnowledgeDocument(workspaceB.id, user.id)

      const result =
        await WhatsAppAiKnowledgeDocumentRepository.listByWorkspace(
          workspaceA.id,
        )

      const list = expectOk(result)
      expect(list.map((d) => d.id)).toEqual([b.id, a.id])
    })
  })

  describe('listReadyTextsByWorkspace()', () => {
    it('should return only READY documents with text', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      await seedWhatsAppAiKnowledgeDocument(workspace.id, user.id, {
        filename: 'pronto.pdf',
        status: 'READY',
        extractedText: 'conteúdo A',
      })
      await seedWhatsAppAiKnowledgeDocument(workspace.id, user.id, {
        filename: 'processando.pdf',
        status: 'PROCESSING',
        extractedText: null,
      })
      await seedWhatsAppAiKnowledgeDocument(workspace.id, user.id, {
        filename: 'falhou.pdf',
        status: 'FAILED',
        extractedText: null,
      })

      const result =
        await WhatsAppAiKnowledgeDocumentRepository.listReadyTextsByWorkspace(
          workspace.id,
        )

      const list = expectOk(result)
      expect(list).toEqual([
        { filename: 'pronto.pdf', extractedText: 'conteúdo A' },
      ])
    })
  })

  describe('create() + findById()', () => {
    it('should not find a document from another workspace', async () => {
      const [workspaceA, workspaceB, user] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
      ])
      const doc = await seedWhatsAppAiKnowledgeDocument(workspaceA.id, user.id)

      const found = expectOk(
        await WhatsAppAiKnowledgeDocumentRepository.findById(
          doc.id,
          workspaceB.id,
        ),
      )
      expect(found).toBeNull()
    })
  })
})
