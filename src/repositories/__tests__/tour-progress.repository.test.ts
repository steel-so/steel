import { describe, expect, it } from 'vitest'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { TourProgressRepository } from '../tour-progress.repository'

async function seedUser(id = 'user_tour_test') {
  return prisma.user.create({
    data: {
      id,
      name: 'Tour User',
      email: `${id}@example.com`,
      username: id,
    },
  })
}

describe('TourProgressRepository', () => {
  describe('listByUser()', () => {
    it('should return only the rows of that user, ordered by key', async () => {
      const user = await seedUser()
      const other = await seedUser('user_tour_other')
      await TourProgressRepository.upsert(user.id, {
        key: 'platform.home',
        version: 1,
        status: 'COMPLETED',
      })
      await TourProgressRepository.upsert(user.id, {
        key: 'crm.leads',
        version: 1,
        status: 'SKIPPED',
      })
      await TourProgressRepository.upsert(other.id, {
        key: 'zap.conversations',
        version: 1,
        status: 'COMPLETED',
      })

      const rows = expectOk(await TourProgressRepository.listByUser(user.id))

      expect(rows.map((row) => row.tourKey)).toEqual([
        'crm.leads',
        'platform.home',
      ])
    })
  })
})
