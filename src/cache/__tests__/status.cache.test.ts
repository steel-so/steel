import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { StatusCache } from '@/src/cache/status.cache'
import * as redisModule from '@/src/lib/redis'
import { redis } from '@/src/lib/redis'

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(async () => {
  if (redis.isOpen) await redis.disconnect()
})

describe('StatusCache', () => {
  it('should degrade to a miss when redis is unavailable', async () => {
    vi.spyOn(redisModule, 'ensureRedisConnected').mockRejectedValue(
      new Error('redis down'),
    )

    expect(await StatusCache.get()).toBeNull()
    await expect(
      StatusCache.set({
        overallStatus: 'OPERATIONAL',
        generatedAt: '2025-05-01T00:00:00.000Z',
        components: [],
      }),
    ).resolves.toBeUndefined()
    await expect(StatusCache.invalidate()).resolves.toBeUndefined()
  })
})
