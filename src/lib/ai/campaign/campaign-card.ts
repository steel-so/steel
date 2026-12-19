import type { CrmCampaignIssueDTO } from '@/types/crm-campaign'
import type { AiCampaignCardDTO } from '@/types/steel-ai'
import { campaignIssueWhere } from '../tools/crm/campaign-issues'

/**
 * Chat cards of the campaign-by-conversation tools (ADR 0077/0078). The
 * cards are rebuilt from a tool result `data` (stream and stored TOOL rows
 * alike) by copying an explicit allow-list of fields, so a field added to a
 * service DTO later never reaches the browser by accident: only counts,
 * ids, the masked sample the server already built and pt-BR hints (LGPD).
 * Dependency-free of the tool registry, like `knowledge/citations.ts`.
 */

export const CAMPAIGN_CARD_TOOLS = {
  preview: 'crm_apollo_preview_campaign',
  duplicates: 'crm_apollo_check_duplicates',
  cost: 'crm_apollo_estimate_cost',
  import: 'crm_apollo_propose_import',
  draft: 'crm_campaign_save_draft',
  launch: 'crm_campaign_propose_launch',
  wizard: 'crm_campaign_open_wizard',
} as const

/** Read tools whose result is shown as a card under the tool chip. */
export const CAMPAIGN_READ_CARD_TOOLS: ReadonlySet<string> = new Set([
  CAMPAIGN_CARD_TOOLS.preview,
  CAMPAIGN_CARD_TOOLS.duplicates,
  CAMPAIGN_CARD_TOOLS.cost,
  CAMPAIGN_CARD_TOOLS.wizard,
])

/** Longest text copied into a card, and the longest list shown. */
const MAX_TEXT = 160
const MAX_ITEMS = 20
const MAX_SAMPLE = 10
const MAX_FUNNEL = 6

type Rec = Record<string, unknown>

const isRec = (value: unknown): value is Rec =>
  !!value && typeof value === 'object' && !Array.isArray(value)

const text = (value: unknown): string | null =>
  typeof value === 'string' ? value.slice(0, MAX_TEXT) : null

const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const count = (value: unknown): number => num(value) ?? 0

const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === 'string')
        .slice(0, MAX_ITEMS)
        .map((item) => item.slice(0, MAX_TEXT))
    : []

const PHONE = ['YES', 'MAYBE', 'NO'] as const

function dedupeCount(value: unknown) {
  const rec = isRec(value) ? value : {}
  return {
    total: count(rec.total),
    existing: count(rec.existing),
    new: count(rec.new),
  }
}

function previewCard(data: Rec): AiCampaignCardDTO | null {
  const total = num(data.totalEntries)
  if (total === null) return null
  const applied = isRec(data.applied) ? data.applied : {}
  const segment = isRec(applied.segment) ? text(applied.segment.name) : null
  const sample = (Array.isArray(data.sample) ? data.sample : [])
    .filter(isRec)
    .slice(0, MAX_SAMPLE)
    .map((person) => ({
      name: text(person.name) ?? '—',
      title: text(person.title),
      organizationName: text(person.organizationName),
      hasEmail: person.hasEmail === true,
      directPhone: PHONE.find((p) => p === person.directPhone) ?? 'NO',
      alreadyImported: person.alreadyImported === true,
    }))
  return {
    kind: 'apollo_preview',
    totalEntries: total,
    segment,
    segmentNotFound: applied.segmentNotFound === true,
    cities: strings(applied.cities),
    employeeRanges: strings(applied.employeeRanges),
    titles: strings(applied.titles),
    seniorities: strings(applied.seniorities),
    funnel: (Array.isArray(data.funnel) ? data.funnel : [])
      .filter(isRec)
      .slice(0, MAX_FUNNEL)
      .flatMap((step) => {
        const label = text(step.label)
        const totalEntries = num(step.totalEntries)
        return label && totalEntries !== null ? [{ label, totalEntries }] : []
      }),
    keywords: strings(applied.keywords),
    naicsCodes: strings(applied.naicsCodes),
    sicCodes: strings(applied.sicCodes),
    droppedKeywords: strings(applied.droppedKeywords),
    sample,
  }
}

function duplicatesCard(data: Rec): AiCampaignCardDTO {
  const sample = isRec(data.sample) ? data.sample : null
  const provided = isRec(data.provided) ? data.provided : null
  return {
    kind: 'apollo_duplicates',
    sample: sample
      ? {
          totalEntries: count(sample.totalEntries),
          checked: count(sample.checked),
          alreadyImported: count(sample.alreadyImported),
          new: count(sample.new),
          estimatedNewTotal: num(sample.estimatedNewTotal),
        }
      : null,
    provided: provided
      ? {
          emails: dedupeCount(provided.emails),
          phones: dedupeCount(provided.phones),
          domains: dedupeCount(provided.domains),
          invalid: count(provided.invalid),
          ignoredGenericDomains: strings(provided.ignoredGenericDomains),
          notice: text(provided.notice),
        }
      : null,
  }
}

function costCard(data: Rec): AiCampaignCardDTO | null {
  const credits = isRec(data.credits) ? data.credits : null
  const max = credits ? num(credits.max) : null
  if (!credits || max === null) return null
  const balance = isRec(data.balance) ? data.balance : {}
  const known = balance.known === true
  return {
    kind: 'apollo_cost',
    totalEntries: count(data.totalEntries),
    quantity: count(data.quantity),
    estimatedNew: count(data.estimatedNew),
    revealPhones: data.revealPhones === true,
    credits: {
      expected: count(credits.expected),
      maxWithoutPhones: count(credits.maxWithoutPhones),
      max,
    },
    balance: { known, credits: known ? num(balance.credits) : null },
    sampleChecked: count(data.sampleChecked),
  }
}

function importCard(data: Rec): AiCampaignCardDTO | null {
  const importId = text(data.importId)
  const mailingListId = text(data.mailingListId)
  if (!importId || !mailingListId) return null
  return {
    kind: 'apollo_import',
    importId,
    mailingListId,
    listName: text(data.listName) ?? 'Lista importada',
    requested: count(data.requested),
    revealPhones: data.revealPhones === true,
    ceilingCredits: count(data.ceilingCredits),
  }
}

function channelsOf(value: unknown): ('WHATSAPP' | 'EMAIL')[] | undefined {
  if (!Array.isArray(value)) return undefined
  const known = value.filter(
    (item): item is 'WHATSAPP' | 'EMAIL' =>
      item === 'WHATSAPP' || item === 'EMAIL',
  )
  return known.length > 0 ? [...new Set(known)] : undefined
}

function draftCard(data: Rec): AiCampaignCardDTO | null {
  const campaignId = text(data.id)
  const name = text(data.name)
  if (!campaignId || !name) return null
  const issues = (Array.isArray(data.issues) ? data.issues : [])
    .filter(isRec)
    .slice(0, MAX_ITEMS)
    .map((issue) => ({
      message: text(issue.message) ?? 'Pendência',
      where: campaignIssueWhere({
        step: issue.step as CrmCampaignIssueDTO['step'],
        message: '',
        ...(issue.fix === 'SENDING_DOMAINS' && {
          fix: 'SENDING_DOMAINS' as const,
        }),
      }),
    }))
  return {
    kind: 'campaign_draft',
    campaignId,
    name,
    channel: data.channel === 'EMAIL' ? 'EMAIL' : 'WHATSAPP',
    channels: channelsOf(data.channels),
    created: data.created === true,
    lists: Array.isArray(data.mailingListIds) ? data.mailingListIds.length : 0,
    issues,
  }
}

function launchCard(data: Rec): AiCampaignCardDTO | null {
  const campaignId = text(data.id)
  const name = text(data.name)
  if (!campaignId || !name) return null
  return {
    kind: 'campaign_launch',
    campaignId,
    name,
    status: text(data.status) ?? 'RUNNING',
    messages: count(data.messages),
  }
}

function wizardCard(data: Rec): AiCampaignCardDTO | null {
  if (data.wizard !== true) return null
  return { kind: 'campaign_wizard', campaignId: text(data.campaignId) }
}

/** The card of a campaign tool result `data`, or null (other tool, odd data). */
export function readCampaignCard(
  toolName: string,
  data: unknown,
): AiCampaignCardDTO | null {
  if (!isRec(data)) return null
  switch (toolName) {
    case CAMPAIGN_CARD_TOOLS.preview:
      return previewCard(data)
    case CAMPAIGN_CARD_TOOLS.duplicates:
      return duplicatesCard(data)
    case CAMPAIGN_CARD_TOOLS.cost:
      return costCard(data)
    case CAMPAIGN_CARD_TOOLS.import:
      return importCard(data)
    case CAMPAIGN_CARD_TOOLS.draft:
      return draftCard(data)
    case CAMPAIGN_CARD_TOOLS.launch:
      return launchCard(data)
    case CAMPAIGN_CARD_TOOLS.wizard:
      return wizardCard(data)
    default:
      return null
  }
}
