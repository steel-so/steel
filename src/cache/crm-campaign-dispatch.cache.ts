import { logger } from '@/lib/axiom/logger'
import { ensureRedisConnected } from '@/src/lib/redis'

/**
 * "A round is already waiting in the queue" marker of a campaign channel:
 * `crm:campaign:dispatching:<campaignId>:<channel>`, set by a dispatch for as
 * long as its delayed send jobs take to run out. With a slow pace (up to
 * 120 s between messages a round of 200 lasts hours) the 5-minute safety-net
 * tick would otherwise queue the same still-PENDING rows again and chain
 * new rounds on top of each other.
 *
 * Best effort: Redis down means "not dispatching", i.e. the old behaviour
 * (duplicate jobs are harmless, a row is claimed once).
 */

function key(campaignId: string, channel: string): string {
  return `crm:campaign:dispatching:${campaignId}:${channel}`
}

export const CrmCampaignDispatchCache = {
  /** Marks the round for `ttlMs` (the time its jobs need to run out). */
  async hold(
    campaignId: string,
    channel: string,
    ttlMs: number,
  ): Promise<void> {
    if (ttlMs <= 0) return
    try {
      const client = await ensureRedisConnected()
      await client.set(key(campaignId, channel), '1', { PX: Math.ceil(ttlMs) })
    } catch (cause) {
      logger.warn('crm.campaign.dispatch_cache_unavailable', {
        component: 'CrmCampaignDispatchCache',
        campaignId,
        message: cause instanceof Error ? cause.message : String(cause),
      })
    }
  },

  /** `true` while a round of this channel still waits in the queue. */
  async isHeld(campaignId: string, channel: string): Promise<boolean> {
    try {
      const client = await ensureRedisConnected()
      return (await client.exists(key(campaignId, channel))) === 1
    } catch (cause) {
      logger.warn('crm.campaign.dispatch_cache_unavailable', {
        component: 'CrmCampaignDispatchCache',
        campaignId,
        message: cause instanceof Error ? cause.message : String(cause),
      })
      return false
    }
  },
}
