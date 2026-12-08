/**
 * Pure math of the campaigns report: funnel counters from recipient rows,
 * ratios and cost per result. No database here.
 */

export type CampaignChannel = 'EMAIL' | 'WHATSAPP'

export interface RecipientFacts {
  emailStatus: string
  emailSentAt: Date | null
  emailDeliveredAt: Date | null
  emailOpenedAt: Date | null
  emailClickedAt: Date | null
  emailBouncedAt: Date | null
  whatsappStatus: string
  whatsappSentAt: Date | null
  whatsappDeliveredAt: Date | null
  whatsappReadAt: Date | null
  whatsappClickedAt: Date | null
  whatsappRepliedAt: Date | null
}

export interface ChannelFunnel {
  recipients: number
  sent: number
  delivered: number
  /** E-mail opens or WhatsApp reads. */
  opened: number
  clicked: number
  failed: number
  replied: number
}

type FunnelTotal = Omit<ChannelFunnel, 'recipients'>

export interface CampaignFunnel {
  /** Distinct contacts that went through at least one selected channel. */
  recipients: number
  email: ChannelFunnel
  whatsapp: ChannelFunnel
  total: FunnelTotal
}

export const ALL_CHANNELS: readonly CampaignChannel[] = ['EMAIL', 'WHATSAPP']

function emptyChannel(): ChannelFunnel {
  return {
    recipients: 0,
    sent: 0,
    delivered: 0,
    opened: 0,
    clicked: 0,
    failed: 0,
    replied: 0,
  }
}

export function emptyFunnel(): CampaignFunnel {
  return {
    recipients: 0,
    email: emptyChannel(),
    whatsapp: emptyChannel(),
    total: {
      sent: 0,
      delivered: 0,
      opened: 0,
      clicked: 0,
      failed: 0,
      replied: 0,
    },
  }
}

const present = (value: Date | null) => (value ? 1 : 0)

const TOTAL_KEYS: (keyof FunnelTotal)[] = [
  'sent',
  'delivered',
  'opened',
  'clicked',
  'failed',
  'replied',
]

/** Adds the funnel of another campaign (the aggregate row). */
export function addFunnels(
  into: CampaignFunnel,
  other: CampaignFunnel,
): CampaignFunnel {
  into.recipients += other.recipients
  into.email.recipients += other.email.recipients
  into.whatsapp.recipients += other.whatsapp.recipients
  for (const key of TOTAL_KEYS) {
    into.email[key] += other.email[key]
    into.whatsapp[key] += other.whatsapp[key]
    into.total[key] += other.total[key]
  }
  return into
}

export function funnelFromRecipients(
  rows: readonly RecipientFacts[],
  channels: readonly CampaignChannel[] = ALL_CHANNELS,
): CampaignFunnel {
  const funnel = emptyFunnel()
  const email = channels.includes('EMAIL')
  const whatsapp = channels.includes('WHATSAPP')

  for (const row of rows) {
    const inEmail = email && row.emailStatus !== 'NONE'
    const inWhatsapp = whatsapp && row.whatsappStatus !== 'NONE'
    if (!inEmail && !inWhatsapp) continue
    funnel.recipients += 1

    if (inEmail) {
      const e = funnel.email
      e.recipients += 1
      e.sent += row.emailStatus === 'SENT' || row.emailSentAt ? 1 : 0
      e.delivered += present(row.emailDeliveredAt)
      e.opened += present(row.emailOpenedAt)
      e.clicked += present(row.emailClickedAt)
      e.failed += row.emailStatus === 'FAILED' || row.emailBouncedAt ? 1 : 0
    }
    if (inWhatsapp) {
      const w = funnel.whatsapp
      w.recipients += 1
      w.sent += row.whatsappStatus === 'SENT' || row.whatsappSentAt ? 1 : 0
      w.delivered += present(row.whatsappDeliveredAt)
      w.opened += present(row.whatsappReadAt)
      w.clicked += present(row.whatsappClickedAt)
      w.failed += row.whatsappStatus === 'FAILED' ? 1 : 0
      w.replied += present(row.whatsappRepliedAt)
    }
  }

  for (const key of TOTAL_KEYS) {
    funnel.total[key] = funnel.email[key] + funnel.whatsapp[key]
  }
  return funnel
}

/** `part / whole`, or null when there is nothing to divide by. */
export function ratio(part: number, whole: number): number | null {
  return whole > 0 ? part / whole : null
}

/**
 * Investment per result. Null (sem dados) when no investment was informed
 * or it is zero, and when there is no result to divide by: a cost of zero
 * would read as "free", which the data does not say.
 */
export function costPer(
  investment: number | null | undefined,
  count: number,
): number | null {
  if (investment === null || investment === undefined) return null
  if (!(investment > 0) || count <= 0) return null
  return investment / count
}

export interface CampaignResults {
  leads: number
  leadsCold: number
  leadsWarm: number
  leadsHot: number
  leadsQualified: number
  opportunities: number
  proposals: number
  won: number
  lost: number
  revenue: number
}

export function emptyResults(): CampaignResults {
  return {
    leads: 0,
    leadsCold: 0,
    leadsWarm: 0,
    leadsHot: 0,
    leadsQualified: 0,
    opportunities: 0,
    proposals: 0,
    won: 0,
    lost: 0,
    revenue: 0,
  }
}

export function addResults(
  into: CampaignResults,
  other: CampaignResults,
): CampaignResults {
  for (const key of Object.keys(into) as (keyof CampaignResults)[]) {
    into[key] += other[key]
  }
  return into
}

export interface CampaignMetrics {
  conversionRecipients: number | null
  conversionLeads: number | null
  costPerLead: number | null
  costPerOpportunity: number | null
  costPerSale: number | null
}

export function deriveMetrics(
  recipients: number,
  results: CampaignResults,
  investment: number | null | undefined,
): CampaignMetrics {
  return {
    conversionRecipients: ratio(results.won, recipients),
    conversionLeads: ratio(results.won, results.leads),
    costPerLead: costPer(investment, results.leads),
    costPerOpportunity: costPer(investment, results.opportunities),
    costPerSale: costPer(investment, results.won),
  }
}

/** Sum of the investments that were informed; null when none was. */
export function sumInvestment(
  values: readonly (number | null | undefined)[],
): number | null {
  const informed = values.filter(
    (value): value is number => typeof value === 'number',
  )
  return informed.length === 0
    ? null
    : informed.reduce((sum, value) => sum + value, 0)
}
