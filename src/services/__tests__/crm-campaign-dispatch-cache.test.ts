import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}))

const set = vi.fn()
const exists = vi.fn()
const ensureRedisConnected = vi.fn()
vi.mock('@/src/lib/redis', () => ({
  ensureRedisConnected: () => ensureRedisConnected(),
}))

import { CrmCampaignDispatchCache } from '@/src/cache/crm-campaign-dispatch.cache'

beforeEach(() => {
  vi.clearAllMocks()
  ensureRedisConnected.mockResolvedValue({ set, exists })
})

describe('CrmCampaignDispatchCache', () => {
  it('should hold a campaign channel for the given milliseconds', async () => {
    await CrmCampaignDispatchCache.hold('c1', 'WHATSAPP', 5900_000)
    expect(set).toHaveBeenCalledWith(
      'crm:campaign:dispatching:c1:WHATSAPP',
      '1',
      {
        PX: 5900_000,
      },
    )
  })

  it('should not hold for a zero or negative time', async () => {
    await CrmCampaignDispatchCache.hold('c1', 'WHATSAPP', 0)
    expect(set).not.toHaveBeenCalled()
  })

  it('should report held only while the key exists', async () => {
    exists.mockResolvedValueOnce(1).mockResolvedValueOnce(0)
    expect(await CrmCampaignDispatchCache.isHeld('c1', 'WHATSAPP')).toBe(true)
    expect(await CrmCampaignDispatchCache.isHeld('c1', 'WHATSAPP')).toBe(false)
  })

  it('should behave as not held when Redis is down', async () => {
    ensureRedisConnected.mockRejectedValue(new Error('down'))
    expect(await CrmCampaignDispatchCache.isHeld('c1', 'EMAIL')).toBe(false)
    await expect(
      CrmCampaignDispatchCache.hold('c1', 'EMAIL', 1000),
    ).resolves.toBeUndefined()
  })
})
