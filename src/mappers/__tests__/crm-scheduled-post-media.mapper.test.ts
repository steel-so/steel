import type { CrmScheduledPostMedia } from '@prisma/client'
import { describe, expect, it } from 'vitest'
import { toCrmScheduledPostMediaDTO } from '../crm-social.mapper'

describe('toCrmScheduledPostMediaDTO()', () => {
  it('does not expose the storage key', () => {
    const media: CrmScheduledPostMedia = {
      id: 'm1',
      postId: 'p1',
      kind: 'VIDEO',
      storageKey: 'crm/p1/m1.mp4',
      contentType: 'video/mp4',
      sizeBytes: 2048,
      order: 1,
      createdAt: new Date('2026-11-11T13:00:00.000Z'),
    }

    expect(toCrmScheduledPostMediaDTO(media)).not.toHaveProperty('storageKey')
  })
})
