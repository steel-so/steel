import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import { buildCampaignAudience } from '@/src/lib/crm-campaign/audience'
import { customerToCandidate } from '@/src/lib/crm-campaign/customer-audience'
import { ok, type Result } from '@/src/lib/result'
import { CrmCampaignRepository } from '@/src/repositories/crm-campaign.repository'
import { CrmCampaignAudienceRepository } from '@/src/repositories/crm-campaign-audience.repository'
import { CrmCustomerCampaignRepository } from '@/src/repositories/crm-customer-campaign.repository'
import { CrmSettingsService } from './crm-settings.service'

/**
 * Win-back trigger: when a customer turns INACTIVE (manually or by the daily
 * inactivity job) and the manager enabled it in the CRM settings, the
 * customer joins the chosen RELATIONSHIP campaign. Recorded in
 * `crm_customer_campaign_enrollments` and idempotent per customer+campaign.
 * Best effort: it never fails the inactivation that triggered it.
 */

export type WinbackOutcome =
  | { status: 'enrolled' }
  | {
      status: 'skipped'
      reason:
        | 'disabled'
        | 'campaign_missing'
        | 'campaign_not_running'
        | 'customer_missing'
        | 'customer_not_inactive'
        | 'unreachable'
        | 'already_enrolled'
    }

/** Campaigns that still take recipients; a COMPLETED one is reopened. */
const OPEN_STATUSES = ['SCHEDULED', 'SENDING', 'PAUSED', 'COMPLETED'] as const

async function enroll(
  workspaceId: string,
  customerId: string,
  now: Date,
): Promise<Result<WinbackOutcome>> {
  const settings = await CrmSettingsService.resolve(workspaceId)
  if (!settings.ok) return settings
  const { customerWinbackEnabled, customerWinbackCampaignId } = settings.value
  if (!customerWinbackEnabled || !customerWinbackCampaignId) {
    return ok({ status: 'skipped', reason: 'disabled' })
  }

  const found = await CrmCampaignRepository.findByIdUnscoped(
    customerWinbackCampaignId,
  )
  if (!found.ok) return found
  const campaign = found.value
  if (
    !campaign ||
    campaign.workspaceId !== workspaceId ||
    campaign.purpose !== 'RELATIONSHIP'
  ) {
    return ok({ status: 'skipped', reason: 'campaign_missing' })
  }
  if (!OPEN_STATUSES.some((status) => status === campaign.status)) {
    return ok({ status: 'skipped', reason: 'campaign_not_running' })
  }

  const record = await CrmCustomerCampaignRepository.findAudienceRecord(
    workspaceId,
    customerId,
  )
  if (!record.ok) return record
  if (!record.value)
    return ok({ status: 'skipped', reason: 'customer_missing' })
  if (record.value.status !== 'INACTIVE') {
    return ok({ status: 'skipped', reason: 'customer_not_inactive' })
  }

  const emailOptOuts =
    await CrmCampaignAudienceRepository.emailOptOuts(workspaceId)
  if (!emailOptOuts.ok) return emailOptOuts
  const waOptOuts = campaign.whatsappEnabled
    ? await CrmCampaignAudienceRepository.whatsappOptOuts(workspaceId)
    : ok(new Set<string>())
  if (!waOptOuts.ok) return waOptOuts

  const { rows } = buildCampaignAudience(
    [customerToCandidate(record.value)],
    { ...emailOptOuts.value, waIds: waOptOuts.value },
    {
      whatsappEnabled: campaign.whatsappEnabled,
      emailEnabled: campaign.emailEnabled,
    },
  )
  const row = rows[0]
  const reachable =
    row &&
    (row.emailState.status === 'PENDING' ||
      row.whatsappState.status === 'PENDING')
  if (!row || !reachable)
    return ok({ status: 'skipped', reason: 'unreachable' })

  const enrolled = await CrmCustomerCampaignRepository.enrollWithRecipient({
    workspaceId,
    campaignId: campaign.id,
    customerId,
    customerStatus: 'INACTIVE',
    enrolledAt: now,
    recipient: {
      personId: row.personId,
      leadId: row.leadId,
      name: row.name,
      email: row.email,
      waId: row.waId,
      emailStatus: row.emailState.status,
      emailSkipReason: row.emailState.skipReason,
      whatsappStatus: row.whatsappState.status,
      whatsappSkipReason: row.whatsappState.skipReason,
    },
  })
  if (!enrolled.ok) return enrolled
  if (!enrolled.value) {
    return ok({ status: 'skipped', reason: 'already_enrolled' })
  }

  // A drained campaign was closed by the dispatcher: the new contact reopens
  // it, and the 5-minute tick picks the recipient up like any other.
  if (campaign.status === 'COMPLETED') {
    const reopened = await CrmCampaignRepository.transition(
      campaign.id,
      ['COMPLETED'],
      { status: 'SENDING', completedAt: null },
    )
    if (!reopened.ok) return reopened
  }

  auditMutation({
    entity: 'crm_campaign',
    action: 'update',
    actorId: null,
    targetId: campaign.id,
    meta: { workspaceId, customerId, via: 'customer_winback' },
  })
  return ok({ status: 'enrolled' })
}

export const CrmCustomerWinbackService = {
  /** Called right after a customer turns INACTIVE. */
  async onInactivated(
    workspaceId: string,
    customerId: string,
    now: Date = new Date(),
  ): Promise<WinbackOutcome | null> {
    try {
      const outcome = await enroll(workspaceId, customerId, now)
      if (!outcome.ok) {
        logger.error('crm.customer.winback_failed', {
          component: 'CrmCustomerWinbackService',
          workspaceId,
          customerId,
          reason: outcome.error.code,
        })
        return null
      }
      if (outcome.value.status === 'skipped') {
        logger.info('crm.customer.winback_skipped', {
          component: 'CrmCustomerWinbackService',
          workspaceId,
          customerId,
          reason: outcome.value.reason,
        })
      }
      return outcome.value
    } catch (error) {
      logger.error('crm.customer.winback_failed', {
        component: 'CrmCustomerWinbackService',
        workspaceId,
        customerId,
        message: error instanceof Error ? error.message : String(error),
      })
      return null
    }
  },
}
