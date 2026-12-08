import type { CrmCampaign, CrmCampaignChannel } from '@prisma/client'

const HOUR_MS = 60 * 60 * 1000

export const ATTEMPTS_WINDOW_DAYS = 30

export function otherChannel(channel: CrmCampaignChannel): CrmCampaignChannel {
  return channel === 'EMAIL' ? 'WHATSAPP' : 'EMAIL'
}

type ChannelFlags = Pick<
  CrmCampaign,
  'emailEnabled' | 'whatsappEnabled' | 'firstChannel' | 'whatsappDelayHours'
>

/** With both channels on, the one that is not `firstChannel` waits the delay. */
export function channelDelayMs(
  campaign: ChannelFlags,
  channel: CrmCampaignChannel,
): number {
  if (!campaign.emailEnabled || !campaign.whatsappEnabled) return 0
  return channel === campaign.firstChannel
    ? 0
    : campaign.whatsappDelayHours * HOUR_MS
}

export type RuleSkipReason =
  | 'contact_blocked'
  | 'active_negotiation'
  | 'max_attempts'
  | 'replied'

export interface RuleFacts {
  contactBlocked: boolean
  activeNegotiation: boolean
  attempts: number
  replied: boolean
}

/** First rule that stops a send, or null when the contact may receive it. */
export function firstBlockingRule(
  campaign: Pick<CrmCampaign, 'maxAttemptsPerLead' | 'stopOnReply'>,
  facts: RuleFacts,
): RuleSkipReason | null {
  if (facts.contactBlocked) return 'contact_blocked'
  if (campaign.stopOnReply && facts.replied) return 'replied'
  if (facts.activeNegotiation) return 'active_negotiation'
  if (
    campaign.maxAttemptsPerLead !== null &&
    facts.attempts >= campaign.maxAttemptsPerLead
  ) {
    return 'max_attempts'
  }
  return null
}
