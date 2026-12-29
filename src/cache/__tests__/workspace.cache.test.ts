import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeWorkspaceDTO } from '@/src/__tests__/factories/workspace.factory'
import { WorkspaceCache } from '@/src/cache/workspace.cache'
import * as redisModule from '@/src/lib/redis'
import { ensureRedisConnected, redis } from '@/src/lib/redis'

afterEach(async () => {
  vi.restoreAllMocks()
  const keys = await redis.keys('workspace:*')
  if (keys.length > 0) await redis.del(keys)
})

afterAll(async () => {
  if (redis.isOpen) await redis.disconnect()
})

describe('WorkspaceCache', () => {
  it('should drop the stale plan on invalidate', async () => {
    await ensureRedisConnected()
    await WorkspaceCache.set('stale', createFakeWorkspaceDTO())

    await WorkspaceCache.invalidate('stale')

    expect(await WorkspaceCache.get('stale')).toBeNull()
  })

  it('should degrade to a miss when redis is unavailable', async () => {
    vi.spyOn(redisModule, 'ensureRedisConnected').mockRejectedValue(
      new Error('redis down'),
    )

    expect(await WorkspaceCache.get('down')).toBeNull()
    await expect(
      WorkspaceCache.set('down', createFakeWorkspaceDTO()),
    ).resolves.toBeUndefined()
    await expect(WorkspaceCache.invalidate('down')).resolves.toBeUndefined()
  })
})
