import { describe, expect, it } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWikiComment } from '@/src/__tests__/factories/wiki-comment.factory'
import { seedWikiPage } from '@/src/__tests__/factories/wiki-page.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { WikiCommentRepository } from '../wiki-comment.repository'

async function setupWikiPage() {
  const workspace = await seedWorkspace()
  const author = await seedUser()
  const page = await seedWikiPage(workspace.id, author.id)
  return { page, author }
}

describe('WikiCommentRepository', () => {
  describe('listByWikiPage()', () => {
    it('should list comments ordered by markId then creation, replies included', async () => {
      const { page, author } = await setupWikiPage()
      const rootA = await seedWikiComment(page.id, author.id, {
        markId: 'markA',
      })
      const replyA = await seedWikiComment(page.id, author.id, {
        markId: 'markA',
        parentId: rootA.id,
      })
      const rootB = await seedWikiComment(page.id, author.id, {
        markId: 'markB',
      })

      const result = await WikiCommentRepository.listByWikiPage(page.id)

      expect(expectOk(result).map((c) => c.id)).toEqual([
        rootA.id,
        replyA.id,
        rootB.id,
      ])
    })
  })

  describe('resolve()', () => {
    it('should stamp resolvedAt and resolvedById when resolving', async () => {
      const { page, author } = await setupWikiPage()
      const comment = await seedWikiComment(page.id, author.id)

      const result = await WikiCommentRepository.resolve(comment.id, {
        resolved: true,
        resolvedById: author.id,
      })

      const resolved = expectOk(result)
      expect(resolved.resolved).toBe(true)
      expect(resolved.resolvedAt).not.toBeNull()
      expect(resolved.resolvedById).toBe(author.id)
    })

    it('should clear resolvedAt and resolvedById when unresolving', async () => {
      const { page, author } = await setupWikiPage()
      const comment = await seedWikiComment(page.id, author.id, {
        resolved: true,
        resolvedAt: new Date(),
        resolvedById: author.id,
      })

      const result = await WikiCommentRepository.resolve(comment.id, {
        resolved: false,
        resolvedById: null,
      })

      const unresolved = expectOk(result)
      expect(unresolved.resolved).toBe(false)
      expect(unresolved.resolvedAt).toBeNull()
      expect(unresolved.resolvedById).toBeNull()
    })
  })
})
