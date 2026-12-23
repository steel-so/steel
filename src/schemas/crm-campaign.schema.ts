import z from 'zod'
import { PhoneField } from '@/src/schemas/phone.schema'
import { CrmCampaignCustomerFiltersSchema } from './crm-customer-campaign.schema'
import { CrmLeadStageEnum } from './crm-lead.schema'

export const CRM_CAMPAIGN_LEGAL_BASES = [
  'CONSENT',
  'LEGITIMATE_INTEREST',
  'CONTRACT',
] as const

export const CrmCampaignLegalBasisEnum = z.enum(CRM_CAMPAIGN_LEGAL_BASES)

/** Reports do the cost math in BRL only; more currencies need a rate source. */
export const CRM_CAMPAIGN_INVESTMENT_CURRENCIES = ['BRL'] as const

/** Seconds between two WhatsApp messages ("termômetro de agressividade"). */
export const CRM_CAMPAIGN_SEND_INTERVAL_MIN_SECONDS = 5
export const CRM_CAMPAIGN_SEND_INTERVAL_MAX_SECONDS = 120
export const CRM_CAMPAIGN_SEND_INTERVAL_DEFAULT_SECONDS = 30

/** Fields that stay editable after the campaign leaves DRAFT. */
export const CRM_CAMPAIGN_LIVE_EDITABLE_FIELDS = [
  'investmentAmount',
  'investmentCurrency',
  // Only the batches not queued yet use the new pace.
  'sendIntervalSeconds',
] as const

export const CrmCampaignDestinationTypeEnum = z.enum([
  'FORM',
  'SITE_PAGE',
  'EXTERNAL_URL',
])

export const CrmCampaignChannelEnum = z.enum(['EMAIL', 'WHATSAPP'])

export const CrmCampaignPurposeEnum = z.enum(['SALES', 'RELATIONSHIP'])

/** Who receives the campaign. Sources are unioned and deduplicated. */
export const CrmCampaignAudienceSchema = z.object({
  mailingListIds: z.array(z.string().min(1)).max(50).default([]),
  allPeople: z.boolean().default(false),
  leadStages: z.array(CrmLeadStageEnum).max(10).default([]),
  /** Dynamic segments, resolved when the campaign is built (CRM > Segmentação). */
  segmentIds: z.array(z.string().min(1)).max(50).optional(),
  /** Customers (CRM > Clientes) that match the filters; absent = not a source. */
  customers: CrmCampaignCustomerFiltersSchema.optional(),
})

export type CrmCampaignAudience = z.infer<typeof CrmCampaignAudienceSchema>

/** Where the value of a Meta template variable comes from. */
export const CRM_CAMPAIGN_VARIABLE_SOURCES = [
  'name',
  'first_name',
  'link',
  'link_code',
  'contracted_product',
  'contract_due_date',
  'static',
  'custom_field',
] as const

/** CRM records a custom field can be read from, per recipient. */
export const CRM_CAMPAIGN_CUSTOM_FIELD_ENTITIES = [
  'PERSON',
  'COMPANY',
  'OPPORTUNITY',
] as const

/**
 * `value` is the fixed text of `static` and the fallback of `custom_field`
 * (used when the recipient has no value in the chosen field).
 */
export const CrmCampaignVariableSourceSchema = z
  .object({
    source: z.enum(CRM_CAMPAIGN_VARIABLE_SOURCES),
    value: z.string().max(500).optional(),
    entity: z.enum(CRM_CAMPAIGN_CUSTOM_FIELD_ENTITIES).optional(),
    key: z.string().min(1).max(80).optional(),
  })
  .refine((v) => v.source !== 'static' || Boolean(v.value?.trim()), {
    message: 'Informe o texto fixo da variável',
    path: ['value'],
  })
  .refine((v) => v.source !== 'custom_field' || Boolean(v.entity && v.key), {
    message: 'Escolha o campo customizado da variável',
    path: ['key'],
  })

export type CrmCampaignVariableSource = z.infer<
  typeof CrmCampaignVariableSourceSchema
>

const VariableMapSchema = z.record(
  z.string().regex(/^\d+$/),
  CrmCampaignVariableSourceSchema,
)

export const CrmCampaignWhatsAppVariablesSchema = z.object({
  header: VariableMapSchema.default({}),
  body: VariableMapSchema.default({}),
  buttons: VariableMapSchema.default({}),
})

export type CrmCampaignWhatsAppVariables = z.infer<
  typeof CrmCampaignWhatsAppVariablesSchema
>

export const CreateCrmCampaignSchema = z.object({
  name: z.string().trim().min(1, 'Dê um nome à campanha').max(120),
})

export type CreateCrmCampaignDTO = z.infer<typeof CreateCrmCampaignSchema>

const nullableId = z.string().min(1).nullable().optional()

/** Draft edits — every field is optional so the wizard saves any time. */
export const UpdateCrmCampaignSchema = z
  .object({
    name: z.string().trim().min(1, 'Dê um nome à campanha').max(120),
    utmMedium: z
      .string()
      .trim()
      .min(1)
      .max(60)
      .regex(/^[a-z0-9_-]+$/i, 'Use letras, números, "-" ou "_"'),
    destinationType: CrmCampaignDestinationTypeEnum.nullable(),
    formId: nullableId,
    siteId: nullableId,
    sitePageId: nullableId,
    externalUrl: z
      .url({ protocol: /^https?$/, error: 'Informe um link http(s) válido' })
      .max(2000)
      .nullable(),
    emailEnabled: z.boolean(),
    emailFrom: z.email('Remetente inválido').nullable(),
    emailSubject: z.string().trim().max(200).nullable(),
    emailPreheader: z.string().trim().max(200).nullable(),
    emailTemplateId: nullableId,
    emailLegalBasis: CrmCampaignLegalBasisEnum.nullable(),
    audience: CrmCampaignAudienceSchema,
    whatsappEnabled: z.boolean(),
    whatsappConnectionId: nullableId,
    whatsappTemplateId: nullableId,
    whatsappVariables: CrmCampaignWhatsAppVariablesSchema.nullable(),
    whatsappText: z.string().max(4000).nullable(),
    whatsappMediaUrl: z.url('Link de mídia inválido').max(1000).nullable(),
    whatsappQuickReplyId: nullableId,
    whatsappDelayHours: z.number().int().min(0).max(720),
    firstChannel: CrmCampaignChannelEnum,
    purpose: CrmCampaignPurposeEnum,
    productId: nullableId,
    maxAttemptsPerLead: z.number().int().min(1).max(50).nullable(),
    stopOnReply: z.boolean(),
    fallbackCampaignId: nullableId,
    fallbackAfterDays: z.number().int().min(1).max(365).nullable(),
    whatsappLegalBasis: CrmCampaignLegalBasisEnum.nullable(),
    scheduledAt: z.coerce.date().nullable(),
    sendWindowStartHour: z.number().int().min(0).max(23).nullable(),
    sendWindowEndHour: z.number().int().min(1).max(24).nullable(),
    sendWeekdaysOnly: z.boolean(),
    sendIntervalSeconds: z
      .number()
      .int()
      .min(
        CRM_CAMPAIGN_SEND_INTERVAL_MIN_SECONDS,
        `O intervalo mínimo é ${CRM_CAMPAIGN_SEND_INTERVAL_MIN_SECONDS} segundos`,
      )
      .max(
        CRM_CAMPAIGN_SEND_INTERVAL_MAX_SECONDS,
        `O intervalo máximo é ${CRM_CAMPAIGN_SEND_INTERVAL_MAX_SECONDS} segundos`,
      ),
    investmentAmount: z
      .number({ error: 'Informe um valor válido' })
      .min(0, 'O investimento não pode ser negativo')
      .max(999_999_999_999.99)
      .nullable(),
    investmentCurrency: z.enum(CRM_CAMPAIGN_INVESTMENT_CURRENCIES),
  })
  .partial()
  .refine(
    (v) =>
      v.sendWindowStartHour == null ||
      v.sendWindowEndHour == null ||
      v.sendWindowStartHour !== v.sendWindowEndHour,
    {
      message: 'O início e o fim da janela de envio precisam ser diferentes',
      path: ['sendWindowEndHour'],
    },
  )

export type UpdateCrmCampaignDTO = z.infer<typeof UpdateCrmCampaignSchema>

/**
 * Models sometimes send `channels` as text ("EMAIL", "EMAIL,WHATSAPP" or a
 * JSON array in a string): turn it into a list instead of failing the call.
 */
function asChannelList(value: unknown): unknown {
  if (typeof value !== 'string') return value
  const text = value.trim()
  if (text.startsWith('[')) {
    try {
      return JSON.parse(text)
    } catch {
      return value
    }
  }
  return text
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map((part) => part.toUpperCase())
}

/**
 * Draft saved by the AI (ADR 0078): creates a campaign in DRAFT (needs
 * `name` and `channel`) or edits one (`campaignId`). Only what a draft
 * stores; nothing here sends or schedules.
 */
export const SaveCrmCampaignDraftSchema = z
  .object({
    campaignId: z.string().min(1).optional(),
    /** An existing draft the user NAMED; the tool resolves it to campaignId. */
    campaignName: z.string().trim().min(1).max(120).optional(),
    name: z.string().trim().min(1).max(120).optional(),
    channel: CrmCampaignChannelEnum.optional(),
    /**
     * Both channels at once (multichannel): the first one is sent first.
     * Wins over `channel` when both are given.
     */
    channels: z.preprocess(
      asChannelList,
      z.array(CrmCampaignChannelEnum).min(1).max(2).optional(),
    ),
    /** Audience: lists of contacts (e.g. the one an Apollo import created). */
    mailingListIds: z.array(z.string().min(1)).min(1).max(50).optional(),
    whatsappConnectionId: z.string().min(1).optional(),
    whatsappTemplateId: z.string().min(1).optional(),
    whatsappText: z.string().trim().min(1).max(4000).optional(),
    emailSubject: z.string().trim().min(1).max(200).optional(),
    emailPreheader: z.string().trim().max(200).optional(),
    emailTemplateId: z.string().min(1).optional(),
    /** Optional link (ADR 0065): a form or an external page, never both. */
    formId: z.string().min(1).optional(),
    externalUrl: z
      .url({ protocol: /^https?$/, error: 'Informe um link http(s) válido' })
      .max(2000)
      .optional(),
    utmMedium: z
      .string()
      .trim()
      .min(1)
      .max(60)
      .regex(/^[a-z0-9_-]+$/i, 'Use letras, números, "-" ou "_"')
      .optional(),
    /** Cadence. */
    sendIntervalSeconds: z
      .number()
      .int()
      .min(CRM_CAMPAIGN_SEND_INTERVAL_MIN_SECONDS)
      .max(CRM_CAMPAIGN_SEND_INTERVAL_MAX_SECONDS)
      .optional(),
    sendWindowStartHour: z.number().int().min(0).max(23).optional(),
    sendWindowEndHour: z.number().int().min(1).max(24).optional(),
    sendWeekdaysOnly: z.boolean().optional(),
    maxAttemptsPerLead: z.number().int().min(1).max(50).optional(),
    stopOnReply: z.boolean().optional(),
    /**
     * Start date (ISO 8601 WITH offset, e.g. 2026-12-24T09:00:00-03:00); null
     * clears it. The future window is checked by `parseCampaignScheduledAt`
     * (tool preview and draft service), not here, because it depends on now.
     */
    scheduledAt: z.iso
      .datetime({
        offset: true,
        error:
          'Informe a data em ISO 8601 com fuso, ex.: 2026-12-24T09:00:00-03:00. Se o usuário não deu data e hora claras, pergunte.',
      })
      .nullable()
      .optional(),
  })
  .refine(
    (v) =>
      Boolean(v.campaignId) ||
      Boolean(v.campaignName) ||
      Boolean(v.name && (v.channel || v.channels)),
    {
      message: 'Para criar um rascunho informe name e channel (ou channels)',
      path: ['name'],
    },
  )
  .refine(
    (v) => !v.channels || new Set(v.channels).size === v.channels.length,
    {
      message: 'Não repita o mesmo canal em channels',
      path: ['channels'],
    },
  )
  .refine((v) => !(v.formId && v.externalUrl), {
    message: 'Informe só um destino: formId ou externalUrl',
    path: ['externalUrl'],
  })
  .refine(
    (v) =>
      v.sendWindowStartHour === undefined ||
      v.sendWindowEndHour === undefined ||
      v.sendWindowStartHour !== v.sendWindowEndHour,
    {
      message: 'O início e o fim da janela de envio precisam ser diferentes',
      path: ['sendWindowEndHour'],
    },
  )

export type SaveCrmCampaignDraftInput = z.infer<
  typeof SaveCrmCampaignDraftSchema
>

/** AI proposal to launch a DRAFT campaign (ADR 0078, confirmation 2). */
export const ProposeCrmCampaignLaunchSchema = z.object({
  // Filled by the tool (newest draft or the named one) when the model has no id.
  campaignId: z.string().min(1).optional(),
  // How the launch starts: the user chooses explicitly (now or a date). The
  // tool refuses a proposal without it, so the model asks instead of guessing.
  startMode: z.enum(['NOW', 'SCHEDULED']).optional(),
  // With SCHEDULED: validated by the tool and stored on the draft only when the
  // user confirms the card.
  scheduledAt: z.iso
    .datetime({
      offset: true,
      error:
        'Informe a data em ISO 8601 com fuso, ex.: 2026-12-24T09:00:00-03:00. Se o usuário não deu data e hora claras, pergunte.',
    })
    .optional(),
})

export type ProposeCrmCampaignLaunchInput = z.infer<
  typeof ProposeCrmCampaignLaunchSchema
>

export const LaunchCrmCampaignSchema = z.object({
  /** Who launches declares the legal basis (LGPD) of every active channel. */
  confirmLegalBasis: z.literal(true, {
    error: 'Confirme a base legal para o envio',
  }),
})

export type LaunchCrmCampaignDTO = z.infer<typeof LaunchCrmCampaignSchema>

export const ControlCrmCampaignSchema = z.object({
  action: z.enum(['pause', 'resume', 'cancel']),
})

export type ControlCrmCampaignDTO = z.infer<typeof ControlCrmCampaignSchema>

/** Most contacts one resend request takes; the rest stay failed for the next. */
export const CRM_CAMPAIGN_RESEND_MAX = 500
/** Rows in one failed-contacts CSV; larger sets are cut and flagged. */
export const CRM_CAMPAIGN_ERRORS_EXPORT_MAX = 5000

/**
 * Manual resend of WhatsApp failures: chosen contacts (`recipientIds`) or a
 * filter (`errorCode`, `search`); nothing = every failure of the campaign.
 */
export const ResendCrmCampaignFailedSchema = z.object({
  recipientIds: z
    .array(z.string().min(1))
    .min(1)
    .max(CRM_CAMPAIGN_RESEND_MAX)
    .optional(),
  errorCode: z
    .string()
    .regex(/^\d{3,6}$/, 'Código de erro inválido')
    .optional(),
  search: z.string().trim().max(120).optional(),
})

export type ResendCrmCampaignFailedDTO = z.infer<
  typeof ResendCrmCampaignFailedSchema
>

export const ExportCrmCampaignWhatsAppErrorsQuerySchema = z.object({
  errorCode: z
    .string()
    .regex(/^\d{3,6}$/, 'Código de erro inválido')
    .optional(),
})

export const CrmCampaignAudiencePreviewSchema = z.object({
  audience: CrmCampaignAudienceSchema,
  emailEnabled: z.boolean().default(true),
  whatsappEnabled: z.boolean().default(false),
})

export type CrmCampaignAudiencePreviewInput = Omit<
  z.infer<typeof CrmCampaignAudiencePreviewSchema>,
  'emailEnabled'
> & { emailEnabled?: boolean }

export const CrmCampaignTestSendSchema = z
  .object({
    email: z.email('E-mail inválido').optional(),
    phone: PhoneField.optional(),
  })
  .refine((v) => Boolean(v.email || v.phone), {
    message: 'Informe um e-mail ou um WhatsApp para o teste',
    path: ['email'],
  })

export type CrmCampaignTestSendDTO = z.infer<typeof CrmCampaignTestSendSchema>

export const ListCrmCampaignRecipientsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(120).optional(),
  /** Only WhatsApp failures with this Meta error code (e.g. `131049`). */
  errorCode: z
    .string()
    .regex(/^\d{3,6}$/, 'Código de erro inválido')
    .optional(),
})

export type ListCrmCampaignRecipientsQuery = z.infer<
  typeof ListCrmCampaignRecipientsQuerySchema
>

export const ListCrmCampaignLinkClicksQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  url: z.string().trim().max(2000).optional(),
})

export type ListCrmCampaignLinkClicksQuery = z.infer<
  typeof ListCrmCampaignLinkClicksQuerySchema
>

/**
 * Campaign parameters a public site page / form forwards with the visit
 * or the submission (read from its own URL).
 */
export const CrmCampaignRefSchema = z.object({
  ref: z.string().max(200).optional(),
  utmCampaign: z.string().max(200).optional(),
  utmSource: z.string().max(200).optional(),
  /** Site page the form was sent from (the `site.form` element). */
  siteSlug: z.string().max(80).optional(),
  sitePageId: z.string().max(40).optional(),
})

export type CrmCampaignRefDTO = z.infer<typeof CrmCampaignRefSchema>

/** Resend webhook event (only the fields the campaign tracking reads). */
export const ResendWebhookEventSchema = z.object({
  type: z.string().min(1),
  created_at: z.string().optional(),
  data: z
    .object({
      email_id: z.string().min(1),
    })
    .loose(),
})

export type ResendWebhookEvent = z.infer<typeof ResendWebhookEventSchema>

export const ArchiveCrmCampaignSchema = z.object({ archived: z.boolean() })

export type ArchiveCrmCampaignDTO = z.infer<typeof ArchiveCrmCampaignSchema>
