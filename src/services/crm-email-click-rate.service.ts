import { clickRatePercent } from '@/src/lib/crm-email-click-rate'
import { ok, type Result } from '@/src/lib/result'
import { CrmEmailEngagementRepository } from '@/src/repositories/crm-email-engagement.repository'
import type { CrmEmailClickRateDTO } from '@/types/crm-email-marketing'
import { assertModuleMember } from './authz'

/** Click rate (clicked ÷ delivered, %) of campaigns, newsletters and both. */
export const CrmEmailClickRateService = {
  async get(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<CrmEmailClickRateDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'email',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const [campaigns, newsletters] = await Promise.all([
      CrmEmailEngagementRepository.campaigns(workspaceId),
      CrmEmailEngagementRepository.newsletters(workspaceId),
    ])
    if (!campaigns.ok) return campaigns
    if (!newsletters.ok) return newsletters

    const total = {
      delivered: campaigns.value.delivered + newsletters.value.delivered,
      clicked: campaigns.value.clicked + newsletters.value.clicked,
    }
    return ok({
      total: { ...total, ratePercent: clickRatePercent(total) },
      campaigns: {
        ...campaigns.value,
        ratePercent: clickRatePercent(campaigns.value),
      },
      newsletters: {
        ...newsletters.value,
        ratePercent: clickRatePercent(newsletters.value),
      },
    })
  },
}
