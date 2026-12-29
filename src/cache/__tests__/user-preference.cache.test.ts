import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeUserPreferenceDTO } from '@/src/__tests__/factories/user-preference.factory'
import { UserPreferenceCache } from '@/src/cache/user-preference.cache'
import * as redisModule from '@/src/lib/redis'
import { redis } from '@/src/lib/redis'

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(async () => {
  if (redis.isOpen) await redis.disconnect()
})

describe('UserPreferenceCache', () => {
  it('should degrade to a miss when redis is unavailable', async () => {
    vi.spyOn(redisModule, 'ensureRedisConnected').mockRejectedValue(
      new Error('redis down'),
    )

    expect(await UserPreferenceCache.get('down')).toBeNull()
    await expect(
      UserPreferenceCache.set('down', createFakeUserPreferenceDTO()),
    ).resolves.toBeUndefined()
    await expect(
      UserPreferenceCache.invalidate('down'),
    ).resolves.toBeUndefined()
  })
})
