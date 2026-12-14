import type { CrmCampaignDetailDTO } from '@/types/crm-campaign'

/** Fields the wizard edits — saved as one PATCH. */
export type CampaignDraft = Pick<
  CrmCampaignDetailDTO,
  | 'name'
  | 'utmMedium'
  | 'destinationType'
  | 'formId'
  | 'siteId'
  | 'sitePageId'
  | 'externalUrl'
  | 'emailEnabled'
  | 'emailFrom'
  | 'emailSubject'
  | 'emailPreheader'
  | 'emailTemplateId'
  | 'emailLegalBasis'
  | 'audience'
  | 'whatsappEnabled'
  | 'whatsappConnectionId'
  | 'whatsappTemplateId'
  | 'whatsappVariables'
  | 'whatsappText'
  | 'whatsappMediaUrl'
  | 'whatsappQuickReplyId'
  | 'whatsappDelayHours'
  | 'investmentAmount'
  | 'investmentCurrency'
  | 'firstChannel'
  | 'purpose'
  | 'productId'
  | 'maxAttemptsPerLead'
  | 'stopOnReply'
  | 'fallbackCampaignId'
  | 'fallbackAfterDays'
  | 'whatsappLegalBasis'
  | 'scheduledAt'
  | 'sendWindowStartHour'
  | 'sendWindowEndHour'
  | 'sendWeekdaysOnly'
  | 'sendIntervalSeconds'
>

export type DraftChange = (patch: Partial<CampaignDraft>) => void

export function draftFromCampaign(c: CrmCampaignDetailDTO): CampaignDraft {
  return {
    name: c.name,
    utmMedium: c.utmMedium,
    destinationType: c.destinationType,
    formId: c.formId,
    siteId: c.siteId,
    sitePageId: c.sitePageId,
    externalUrl: c.externalUrl,
    emailEnabled: c.emailEnabled,
    emailFrom: c.emailFrom,
    emailSubject: c.emailSubject,
    emailPreheader: c.emailPreheader,
    emailTemplateId: c.emailTemplateId,
    emailLegalBasis: c.emailLegalBasis,
    audience: c.audience,
    whatsappEnabled: c.whatsappEnabled,
    whatsappConnectionId: c.whatsappConnectionId,
    whatsappTemplateId: c.whatsappTemplateId,
    whatsappVariables: c.whatsappVariables,
    whatsappText: c.whatsappText,
    whatsappMediaUrl: c.whatsappMediaUrl,
    whatsappQuickReplyId: c.whatsappQuickReplyId,
    whatsappDelayHours: c.whatsappDelayHours,
    investmentAmount: c.investmentAmount,
    investmentCurrency: c.investmentCurrency,
    firstChannel: c.firstChannel,
    purpose: c.purpose,
    productId: c.productId,
    maxAttemptsPerLead: c.maxAttemptsPerLead,
    stopOnReply: c.stopOnReply,
    fallbackCampaignId: c.fallbackCampaignId,
    fallbackAfterDays: c.fallbackAfterDays,
    whatsappLegalBasis: c.whatsappLegalBasis,
    scheduledAt: c.scheduledAt,
    sendWindowStartHour: c.sendWindowStartHour,
    sendWindowEndHour: c.sendWindowEndHour,
    sendWeekdaysOnly: c.sendWeekdaysOnly,
    sendIntervalSeconds: c.sendIntervalSeconds,
  }
}

/** Empty strings become null so optional fields clear on the server. */
export function draftToPatch(draft: CampaignDraft): Omit<
  CampaignDraft,
  'sendIntervalSeconds'
> & {
  sendIntervalSeconds?: number
} {
  // An old campaign has no interval (null): leave it out, the server only
  // accepts 5 to 120 and null keeps the provider pace.
  const { sendIntervalSeconds, ...rest } = draft
  const blank = (value: string | null) =>
    value === null || value.trim() === '' ? null : value.trim()
  return {
    ...rest,
    ...(sendIntervalSeconds === null ? {} : { sendIntervalSeconds }),
    externalUrl: blank(draft.externalUrl),
    emailFrom: blank(draft.emailFrom),
    emailSubject: blank(draft.emailSubject),
    emailPreheader: blank(draft.emailPreheader),
    // One legal basis is asked; WhatsApp follows the e-mail's unless a
    // campaign saved before that already had its own.
    whatsappLegalBasis: draft.whatsappLegalBasis ?? draft.emailLegalBasis,
    whatsappText: draft.whatsappText?.trim() ? draft.whatsappText : null,
    whatsappMediaUrl: blank(draft.whatsappMediaUrl),
  }
}
