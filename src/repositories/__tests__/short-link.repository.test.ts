import { describe, expect, it } from 'vitest'
import { seedShortLink } from '@/src/__tests__/factories/short-link.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ShortLinkRepository } from '../short-link.repository'

describe('ShortLinkRepository', () => {
  describe('listByUserId()', () => {
    it('should not return links of other users', async () => {
      const [a, b] = await Promise.all([seedUser(), seedUser()])
      await seedShortLink(a.id, { title: 'A' })
      await seedShortLink(b.id, { title: 'B' })

      const result = await ShortLinkRepository.listByUserId(a.id)

      const list = expectOk(result)
      expect(list).toHaveLength(1)
      expect(list[0].title).toBe('A')
    })
  })
})
