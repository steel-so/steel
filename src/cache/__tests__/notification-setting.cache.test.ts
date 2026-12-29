import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeNotificationSettingDTO } from '@/src/__tests__/factories/notification-setting.factory'
import { NotificationSettingCache } from '@/src/cache/notification-setting.cache'
import * as redisModule from '@/src/lib/redis'
import { redis } from '@/src/lib/redis'

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(async () => {
  if (redis.isOpen) await redis.disconnect()
})

describe('NotificationSettingCache', () => {
  it('should degrade to a miss when redis is unavailable', async () => {
    vi.spyOn(redisModule, 'ensureRedisConnected').mockRejectedValue(
      new Error('redis down'),
    )

    expect(await NotificationSettingCache.get('down')).toBeNull()
    await expect(
      NotificationSettingCache.set('down', createFakeNotificationSettingDTO()),
    ).resolves.toBeUndefined()
    await expect(
      NotificationSettingCache.invalidate('down'),
    ).resolves.toBeUndefined()
  })
})
