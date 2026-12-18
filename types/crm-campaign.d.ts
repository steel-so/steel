import type { CrmCampaignCustomerFiltersDTO } from './crm-customer-campaign'

export type CrmCampaignStatusDTO =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'SENDING'
  | 'PAUSED'
  | 'COMPLETED'
  | 'CANCELED'
  | 'FAILED'

export type CrmCampaignDestinationTypeDTO = 'FORM' | 'SITE_PAGE' | 'EXTERNAL_URL'

export type CrmCampaignConversionKindDTO =
  /** Legacy: views of the removed landing page editor (old rows only). */
  | 'LANDING_VIEW'
  | 'FORM_SUBMISSION'
  | 'SITE_VIEW'
  | 'SITE_FORM_SUBMISSION'

export type CrmCampaignLegalBasisDTO =
  | 'CONSENT'
  | 'LEGITIMATE_INTEREST'
  | 'CONTRACT'

export type CrmCampaignDeliveryStatusDTO =
  | 'NONE'
  | 'PENDING'
  | 'SENDING'
  | 'SENT'
  | 'FAILED'
  | 'SKIPPED'

export type CrmCampaignChannelDTO = 'EMAIL' | 'WHATSAPP'

export type CrmCampaignPurposeDTO = 'SALES' | 'RELATIONSHIP'

export type CrmCampaignWizardStep = 'destination' | 'content' | 'audience'

export interface CrmCampaignAudienceDTO {
  mailingListIds: string[]
  segmentIds?: string[]
  allPeople: boolean
  leadStages: string[]
  /** Customers source (CRM > Clientes); absent = not a source. */
  customers?: CrmCampaignCustomerFiltersDTO
}

export type CrmCampaignVariableSourceKind =
  | 'name'
  | 'first_name'
  | 'link'
  | 'link_code'
  | 'contracted_product'
  | 'contract_due_date'
  | 'static'
  | 'custom_field'

export type CrmCampaignCustomFieldEntity = 'PERSON' | 'COMPANY' | 'OPPORTUNITY'

export interface CrmCampaignVariableSourceDTO {
  source: CrmCampaignVariableSourceKind
  /** Texto fixo (`static`) or fallback (`custom_field`). */
  value?: string
  entity?: CrmCampaignCustomFieldEntity
  key?: string
}

export interface CrmCampaignCustomFieldOptionDTO {
  entity: CrmCampaignCustomFieldEntity
  key: string
  label: string
}

export interface CrmCampaignWhatsAppVariablesDTO {
  header: Record<string, CrmCampaignVariableSourceDTO>
  body: Record<string, CrmCampaignVariableSourceDTO>
  buttons: Record<string, CrmCampaignVariableSourceDTO>
}

/** Something missing before the campaign can be launched. */
export interface CrmCampaignIssueDTO {
  step: CrmCampaignWizardStep
  message: string
  /** Where the fix lives, when outside the wizard: `SENDING_DOMAINS` =
   * Ajustes › Domínios de e-mail (unverified From, ADR 0055). */
  fix?: 'SENDING_DOMAINS'
}

export interface CrmCampaignLinksDTO {
  /** Destination public URL, without parameters. */
  destination: string | null
  /** Destination URL with the e-mail UTM parameters. */
  email: string | null
  /** Destination URL with the WhatsApp UTM parameters. */
  whatsapp: string | null
}

/** What the campaign links to, as shown in summaries. */
export interface CrmCampaignDestinationDTO {
  type: CrmCampaignDestinationTypeDTO
  /** Site or form name. */
  name: string
  /** Site page title (SITE_PAGE). */
  pageTitle: string | null
  /** Public URL without the campaign parameters. */
  url: string | null
  published: boolean
}

/** One line of the e-mail pre-send checklist (v2 templates). */
export interface CrmCampaignChecklistItemDTO {
  level: 'error' | 'warning'
  message: string
}

export interface CrmCampaignDTO {
  id: string
  workspaceId: string
  name: string
  slug: string
  status: CrmCampaignStatusDTO
  destinationType: CrmCampaignDestinationTypeDTO | null
  formId: string | null
  siteId: string | null
  sitePageId: string | null
  externalUrl: string | null
  utmMedium: string
  emailEnabled: boolean
  emailFrom: string | null
  emailSubject: string | null
  emailPreheader: string | null
  emailTemplateId: string | null
  emailLegalBasis: CrmCampaignLegalBasisDTO | null
  audience: CrmCampaignAudienceDTO
  whatsappEnabled: boolean
  whatsappConnectionId: string | null
  whatsappTemplateId: string | null
  whatsappVariables: CrmCampaignWhatsAppVariablesDTO | null
  whatsappText: string | null
  whatsappMediaUrl: string | null
  whatsappQuickReplyId: string | null
  whatsappDelayHours: number
  /** What the campaign cost; null = not informed. */
  investmentAmount: number | null
  investmentCurrency: string
  firstChannel: CrmCampaignChannelDTO
  purpose: CrmCampaignPurposeDTO
  productId: string | null
  maxAttemptsPerLead: number | null
  stopOnReply: boolean
  fallbackCampaignId: string | null
  fallbackAfterDays: number | null
  whatsappLegalBasis: CrmCampaignLegalBasisDTO | null
  scheduledAt: string | null
  sendWindowStartHour: number | null
  sendWindowEndHour: number | null
  sendWeekdaysOnly: boolean
  /** Seconds between WhatsApp messages (5 to 120); null = provider pace (old campaigns). */
  sendIntervalSeconds: number | null
  consentConfirmedAt: string | null
  launchedAt: string | null
  startAt: string | null
  completedAt: string | null
  archivedAt: string | null
  /** Quality-gate pause reason (fixed prefix), null otherwise. */
  pausedReason: string | null
  createdById: string
  createdAt: string
  updatedAt: string
  links: CrmCampaignLinksDTO
  destination: CrmCampaignDestinationDTO | null
}

export interface CrmCampaignDetailDTO extends CrmCampaignDTO {
  issues: CrmCampaignIssueDTO[]
  /** Checklist of the chosen e-mail template (errors also block the
   * launch through `issues`). */
  emailChecklist: CrmCampaignChecklistItemDTO[]
}

export interface CrmCampaignKpisDTO {
  recipients: number
  emailSent: number
  emailDelivered: number
  emailOpened: number
  emailClicked: number
  emailFailed: number
  whatsappSent: number
  whatsappDelivered: number
  whatsappRead: number
  whatsappReplied: number
  whatsappFailed: number
  conversions: number
}

export interface CrmCampaignListItemDTO extends CrmCampaignDTO {
  kpis: CrmCampaignKpisDTO
}

export interface CrmCampaignEmailFunnelDTO {
  eligible: number
  pending: number
  sent: number
  delivered: number
  opened: number
  clicked: number
  failed: number
  skipped: number
  bounced: number
  unsubscribed: number
}

export interface CrmCampaignWhatsAppFunnelDTO {
  eligible: number
  pending: number
  sent: number
  delivered: number
  read: number
  clicked: number
  replied: number
  failed: number
  skipped: number
}

export interface CrmCampaignConvertedContactDTO {
  id: string
  kind: CrmCampaignConversionKindDTO
  channel: CrmCampaignChannelDTO | null
  recipientId: string | null
  name: string | null
  leadId: string | null
  personId: string | null
  createdAt: string
}

export interface CrmCampaignStatsDTO {
  recipients: number
  email: CrmCampaignEmailFunnelDTO
  whatsapp: CrmCampaignWhatsAppFunnelDTO
  conversions: {
    total: number
    visits: number
    submissions: number
    byChannel: { email: number; whatsapp: number; unknown: number }
    /** Split by where it happened. */
    byDestination: {
      siteView: number
      siteForm: number
      crmForm: number
    }
  }
  convertedContacts: CrmCampaignConvertedContactDTO[]
}

export interface CrmCampaignRecipientDTO {
  id: string
  name: string
  email: string | null
  waId: string | null
  personId: string | null
  leadId: string | null
  emailStatus: CrmCampaignDeliveryStatusDTO
  emailSkipReason: string | null
  emailError: string | null
  emailSentAt: string | null
  emailDeliveredAt: string | null
  emailOpenedAt: string | null
  emailClickedAt: string | null
  emailBouncedAt: string | null
  unsubscribedAt: string | null
  whatsappStatus: CrmCampaignDeliveryStatusDTO
  whatsappSkipReason: string | null
  whatsappError: string | null
  whatsappSentAt: string | null
  whatsappDeliveredAt: string | null
  whatsappReadAt: string | null
  whatsappClickedAt: string | null
  whatsappRepliedAt: string | null
  /** Manual resends after a failure. */
  whatsappResendCount: number
  conversationId: string | null
  convertedAt: string | null
}

export interface CrmCampaignRecipientPageDTO {
  items: CrmCampaignRecipientDTO[]
  total: number
  page: number
  pageSize: number
}

export interface CrmCampaignLinkClickDTO {
  id: string
  recipientId: string
  name: string
  email: string | null
  url: string
  clickedAt: string
  ipAddress: string | null
  userAgent: string | null
}

export interface CrmCampaignLinkClickPageDTO {
  items: CrmCampaignLinkClickDTO[]
  total: number
  page: number
  pageSize: number
}

export interface CrmCampaignChannelReachDTO {
  reachable: number
  optedOut: number
  missing: number
  /** On the communication blocklist (CRM > Configurações). */
  blocked?: number
}

export interface CrmCampaignAudiencePreviewDTO {
  total: number
  email: CrmCampaignChannelReachDTO
  whatsapp: CrmCampaignChannelReachDTO
}

export interface CrmCampaignTemplateFieldsDTO {
  headerVariables: number
  bodyVariables: number
  bodyText: string
  /** Indexes of URL buttons with a dynamic `{{1}}` suffix. */
  urlButtons: number[]
}

export type CrmCampaignTemplateQualityDTO =
  | 'GREEN'
  | 'YELLOW'
  | 'RED'
  | 'UNKNOWN'

/** A template button as the campaign shows it. */
export interface CrmCampaignTemplateButtonDTO {
  type: 'REPLY' | 'URL'
  label: string
  /** URL buttons: the URL (with `{{1}}` when dynamic). */
  url: string | null
  /** URL button whose suffix is a variable (mapped to the campaign link). */
  dynamic: boolean
  /** Reply buttons: how many actions run on click. */
  actionCount: number
}

export interface CrmCampaignWhatsAppTemplateOptionDTO {
  id: string
  name: string
  language: string
  category: string
  status: 'APPROVED' | 'PAUSED' | 'DISABLED'
  quality: CrmCampaignTemplateQualityDTO
  /** Media header format (IMAGE/VIDEO/DOCUMENT) or TEXT. */
  headerFormat: 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT' | null
  headerMediaUrl: string | null
  buttons: CrmCampaignTemplateButtonDTO[]
  /** pt-BR reason when the template cannot be used (red, paused, disabled). */
  blockedReason: string | null
  fields: CrmCampaignTemplateFieldsDTO
}

/** Z-API quick reply usable as campaign content. */
export interface CrmCampaignQuickReplyOptionDTO {
  id: string
  shortcut: string
  title: string
  body: string
  mediaUrl: string | null
  buttons: CrmCampaignTemplateButtonDTO[]
}

export interface CrmCampaignWhatsAppConnectionOptionDTO {
  id: string
  label: string
  provider: 'META' | 'ZAPI'
  phoneNumber: string
  /** Approved templates, plus paused/disabled ones shown blocked (Meta). */
  templates: CrmCampaignWhatsAppTemplateOptionDTO[]
}

export interface CrmCampaignSitePageOptionDTO {
  id: string
  title: string
  /** Public path (`''` = home). */
  path: string
  url: string
  isHome: boolean
}

export interface CrmCampaignSiteOptionDTO {
  id: string
  name: string
  slug: string
  /** Public address of the home page. */
  url: string
  published: boolean
  updatedAt: string
  /** Live pages (empty when not published). */
  pages: CrmCampaignSitePageOptionDTO[]
}

/** Where a form is embedded (published site pages). */
export interface CrmCampaignFormEmbedDTO {
  siteId: string
  siteName: string
  pageId: string
  pageTitle: string
  url: string
}

export interface CrmCampaignOptionsDTO {
  baseUrl: string
  sites: CrmCampaignSiteOptionDTO[]
  forms: {
    id: string
    name: string
    published: boolean
    publicToken: string
    /** Public link (`/f/<token>`). */
    url: string
    embeds: CrmCampaignFormEmbedDTO[]
  }[]
  emailTemplates: {
    id: string
    name: string
    subject: string
    /** v2 = Steel Canvas ("Novo editor"), v1 = locked layouts, html = free HTML. */
    editor: 'v2' | 'v1' | 'html'
    updatedAt: string
  }[]
  mailingLists: { id: string; name: string }[]
  products: { id: string; name: string }[]
  relationshipCampaigns: { id: string; name: string }[]
  segments?: { id: string; name: string; target: 'PERSON' | 'LEAD' | 'COMPANY' }[]
  customFields: CrmCampaignCustomFieldOptionDTO[]
  whatsapp: {
    available: boolean
    /** pt-BR reason when unavailable. */
    reason: string | null
    connections: CrmCampaignWhatsAppConnectionOptionDTO[]
    /** Quick replies (Z-API content with buttons). */
    quickReplies: CrmCampaignQuickReplyOptionDTO[]
  }
}

export interface CrmCampaignEmailPreviewDTO {
  subject: string
  html: string
  text: string
}

export type CrmCampaignTestOutcomeDTO = 'sent' | 'failed'

export interface CrmCampaignTestSendResultDTO {
  email: CrmCampaignTestOutcomeDTO | null
  whatsapp: CrmCampaignTestOutcomeDTO | null
  errors: string[]
}

export interface CrmCampaignWhatsAppErrorsDTO {
  /** Messages that left (sent, delivered or read) plus the failures. */
  sentCount: number
  failedCount: number
  /** Failures over the messages that left, 0 to 100. */
  failedPercent: number
  /** Interval chosen on the thermometer; null = provider pace. */
  sendIntervalSeconds: number | null
  byCode: {
    code: string | null
    count: number
    percent: number
    title: string
    resendRisky: boolean
  }[]
}

export interface CrmCampaignResendResultDTO {
  requeued: number
  /** Failures that matched but stayed for the next request (batch cap). */
  remaining: number
  sendIntervalSeconds: number | null
}


/** What `crm_campaign_save_draft` returns: the draft and what still blocks it. */
export interface CrmCampaignDraftSavedDTO {
  id: string
  name: string
  status: CrmCampaignStatusDTO
  /** true when this call created the draft. */
  created: boolean
  /** First channel sent (the only one on a single-channel draft). */
  channel: 'WHATSAPP' | 'EMAIL'
  /** Every active channel; both on a multichannel draft. */
  channels: ('WHATSAPP' | 'EMAIL')[]
  mailingListIds: string[]
  /** What the launch (PR 3c, after a human confirmation) would still refuse. */
  issues: CrmCampaignIssueDTO[]
}

/**
 * Final summary of a campaign launch proposed from the conversation (ADR
 * 0078, confirmation 2). Counts only: no recipient data.
 */
export interface CrmCampaignLaunchPlanDTO {
  campaignId: string
  name: string
  channels: ('WHATSAPP' | 'EMAIL')[]
  lists: number
  /** Messages that would go out: reachable e-mail + WhatsApp recipients. */
  messages: number
  reach: {
    email: CrmCampaignChannelReachDTO | null
    whatsapp: CrmCampaignChannelReachDTO | null
  }
  /** Approved Meta template (WhatsApp) and e-mail subject. */
  whatsappTemplate: string | null
  emailSubject: string | null
  /** E-mail sender (From) of the draft, for the human to check. */
  emailFrom: string | null
  sendWindowStartHour: number | null
  sendWindowEndHour: number | null
  sendWeekdaysOnly: boolean
  sendIntervalSeconds: number | null
  /** Future date when the campaign is scheduled; null = starts on confirm. */
  scheduledAt: string | null
  /** Monthly WhatsApp message limit left; null = no limit applies. */
  planRemaining: number | null
  /** Meta rating of the number and of the template (ADR 0070). */
  numberQuality: CrmCampaignTemplateQualityDTO | null
  templateQuality: CrmCampaignTemplateQualityDTO | null
  emailLegalBasis: CrmCampaignLegalBasisDTO | null
  whatsappLegalBasis: CrmCampaignLegalBasisDTO | null
}

/** What the confirmed launch returns. */
export interface CrmCampaignLaunchedDTO {
  id: string
  name: string
  status: CrmCampaignStatusDTO
  messages: number
}
