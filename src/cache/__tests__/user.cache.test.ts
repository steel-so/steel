import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeUserDTO } from '@/src/__tests__/factories/user.factory'
import { UserCache } from '@/src/cache/user.cache'
import * as redisModule from '@/src/lib/redis'
import { ensureRedisConnected, redis } from '@/src/lib/redis'

afterEach(async () => {
  vi.restoreAllMocks()
  const keys = await redis.keys('user:*')
  if (keys.length > 0) await redis.del(keys)
})

afterAll(async () => {
  if (redis.isOpen) await redis.disconnect()
})

describe('UserCache', () => {
  it('should drop stale memberships and roles on invalidate', async () => {
    await ensureRedisConnected()
    await UserCache.set('stale', createFakeUserDTO())

    await UserCache.invalidate('stale')

    expect(await UserCache.get('stale')).toBeNull()
  })

  it('should degrade to a miss when redis is unavailable', async () => {
    vi.spyOn(redisModule, 'ensureRedisConnected').mockRejectedValue(
      new Error('redis down'),
    )

    expect(await UserCache.get('down')).toBeNull()
    await expect(
      UserCache.set('down', createFakeUserDTO()),
    ).resolves.toBeUndefined()
    await expect(UserCache.invalidate('down')).resolves.toBeUndefined()
  })
})
