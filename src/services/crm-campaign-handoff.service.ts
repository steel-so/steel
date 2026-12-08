import { logger } from '@/lib/axiom/logger'
import { err, ok, type Result } from '@/src/lib/result'
import {
  CrmCampaignRecipientRepository,
  CrmCampaignRepository,
} from '@/src/repositories/crm-campaign.repository'
import { CrmCampaignRulesRepository } from '@/src/repositories/crm-campaign-rules.repository'

const DAY_MS = 24 * 60 * 60 * 1000
const BATCH = 200

/**
 * Moves the contacts who did not answer a campaign into its relationship
 * (nurture) campaign, once `fallbackAfterDays` have passed.
 */
export const CrmCampaignHandoffService = {
  async run(now: Date): Promise<Result<{ handedOff: number }>> {
    const runnable = await CrmCampaignRepository.listRunnable(now)
    if (!runnable.ok) return runnable
    let handedOff = 0

    for (const campaign of runnable.value) {
      if (!campaign.fallbackCampaignId || !campaign.fallbackAfterDays) continue
      const moved = await handOff(
        campaign.id,
        campaign.fallbackCampaignId,
        campaign.workspaceId,
        new Date(now.getTime() - campaign.fallbackAfterDays * DAY_MS),
        now,
      )
      if (!moved.ok) {
        logger.error('crm.campaign.handoff_failed', {
          component: 'CrmCampaignHandoffService',
          campaignId: campaign.id,
          reason: moved.error.code,
        })
        continue
      }
      handedOff += moved.value
    }
    return ok({ handedOff })
  },
}

async function handOff(
  campaignId: string,
  fallbackId: string,
  workspaceId: string,
  before: Date,
  now: Date,
): Promise<Result<number>> {
  const fallback = await CrmCampaignRepository.findByIdUnscoped(fallbackId)
  if (!fallback.ok) return fallback
  const target = fallback.value
  if (
    !target ||
    target.workspaceId !== workspaceId ||
    target.purpose !== 'RELATIONSHIP' ||
    target.status !== 'SENDING'
  ) {
    return ok(0)
  }

  const unanswered = await CrmCampaignRulesRepository.findUnanswered(
    campaignId,
    before,
    BATCH,
  )
  if (!unanswered.ok) return unanswered
  if (unanswered.value.length === 0) return ok(0)

  const existing = await CrmCampaignRulesRepository.existingContacts(fallbackId)
  if (!existing.ok) return existing
  const taken = new Set(
    existing.value.flatMap((row) => [
      row.personId && `p:${row.personId}`,
      row.leadId && `l:${row.leadId}`,
      row.email && `e:${row.email}`,
    ]),
  )

  const fresh = unanswered.value.filter(
    (row) =>
      !taken.has(`p:${row.personId}`) &&
      !taken.has(`l:${row.leadId}`) &&
      !taken.has(`e:${row.email}`),
  )
  if (fresh.length > 0) {
    const created = await CrmCampaignRecipientRepository.createMany(
      fallbackId,
      workspaceId,
      fresh.map((row) => ({
        personId: row.personId,
        leadId: row.leadId,
        name: row.name,
        email: row.email,
        waId: row.waId,
        emailStatus: target.emailEnabled && row.email ? 'PENDING' : 'NONE',
        emailSkipReason: null,
        whatsappStatus: target.whatsappEnabled && row.waId ? 'PENDING' : 'NONE',
        whatsappSkipReason: null,
      })),
    )
    if (!created.ok) return created
  }

  const marked = await CrmCampaignRulesRepository.markHandedOff(
    unanswered.value.map((row) => row.id),
    now,
  )
  if (!marked.ok) return err(marked.error)
  return ok(fresh.length)
}
