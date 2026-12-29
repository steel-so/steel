import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { WorkspaceFeaturesCache } from '@/src/cache/workspace-features.cache'
import * as redisModule from '@/src/lib/redis'
import { ensureRedisConnected, redis } from '@/src/lib/redis'

afterEach(async () => {
  vi.restoreAllMocks()
  const keys = await redis.keys('workspace-features:*')
  if (keys.length > 0) await redis.del(keys)
})

afterAll(async () => {
  if (redis.isOpen) await redis.disconnect()
})

describe('WorkspaceFeaturesCache', () => {
  it('should drop the stale snapshot on invalidate', async () => {
    await ensureRedisConnected()
    await WorkspaceFeaturesCache.set('stale', { plan: 'PRO', overrides: [] })

    await WorkspaceFeaturesCache.invalidate('stale')

    expect(await WorkspaceFeaturesCache.get('stale')).toBeNull()
  })

  it('should expire within 5 minutes so plan changes propagate', async () => {
    await ensureRedisConnected()
    await WorkspaceFeaturesCache.set('ttl', { plan: 'PRO', overrides: [] })

    const ttl = await redis.ttl('workspace-features:ttl')

    expect(ttl).toBeGreaterThan(295)
    expect(ttl).toBeLessThanOrEqual(300)
  })

  it('should degrade to a miss when redis is unavailable', async () => {
    vi.spyOn(redisModule, 'ensureRedisConnected').mockRejectedValue(
      new Error('redis down'),
    )

    expect(await WorkspaceFeaturesCache.get('down')).toBeNull()
    await expect(
      WorkspaceFeaturesCache.set('down', { plan: 'PRO', overrides: [] }),
    ).resolves.toBeUndefined()
    await expect(
      WorkspaceFeaturesCache.invalidate('down'),
    ).resolves.toBeUndefined()
  })
})
