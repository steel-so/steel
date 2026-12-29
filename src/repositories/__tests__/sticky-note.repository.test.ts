import { describe, expect, it } from 'vitest'
import { seedStickyNote } from '@/src/__tests__/factories/sticky-note.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { StickyNoteRepository } from '../sticky-note.repository'

describe('StickyNoteRepository', () => {
  describe('listByUserId()', async () => {
    it('should not return stickies of other users', async () => {
      const [a, b] = await Promise.all([seedUser(), seedUser()])
      await seedStickyNote(a.id)
      await seedStickyNote(b.id)

      const result = await StickyNoteRepository.listByUserId(a.id)

      const list = expectOk(result)
      expect(list).toHaveLength(1)
      expect(list[0].userId).toBe(a.id)
    })
  })
})
