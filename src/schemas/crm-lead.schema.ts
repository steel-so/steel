import z from 'zod'
import { CRM_LEAD_STAGES } from '@/src/lib/crm-funnel'
import { isDayKey, MAX_OWNER_ID_LENGTH } from '@/src/lib/crm-lead-list-filters'
import { LEAD_ORIGINS, normalizeLeadOrigin } from '@/src/lib/crm-lead-origin'
import { LEAD_SIGNAL_KINDS } from '@/src/lib/crm-lead-signals'
import { CRM_OPPORTUNITY_LOSS_REASONS } from '@/src/lib/crm-opportunity-loss-reason'
import { PhoneField } from '@/src/schemas/phone.schema'

export const CrmLeadOriginSchema = z.preprocess(
  normalizeLeadOrigin,
  z.enum(LEAD_ORIGINS, { error: 'Selecione uma origem válida' }),
)

export const CrmLeadStageEnum = z.enum(CRM_LEAD_STAGES)

export const CreateCrmLeadSchema = z
  .object({
    name: z.string().min(1, 'Nome é obrigatório').max(200),
    emails: z.array(z.email()).default([]),
    phones: z.array(PhoneField).default([]),
    company: z.string().max(200).optional(),
    jobTitle: z.string().max(150).optional(),
    city: z.string().max(100).optional(),
    state: z.string().max(2).optional(),
    segment: z.string().max(150).optional(),
    website: z.string().max(300).optional(),
    linkedin: z.string().max(300).optional(),
    source: CrmLeadOriginSchema,
    channel: z.string().max(100).optional(),
    campaign: z.string().max(150).optional(),
    companyId: z.string().min(1).optional(),
    newCompany: z
      .object({
        cnpj: z.string().min(1).max(20),
        name: z.string().min(1).max(200).optional(),
      })
      .optional(),
  })
  .refine((data) => data.emails.length > 0 || data.phones.length > 0, {
    message: 'Informe ao menos um email ou telefone',
    path: ['emails'],
  })
  .refine((data) => !(data.companyId && data.newCompany), {
    message: 'Escolha uma empresa existente ou crie uma nova, não as duas',
    path: ['companyId'],
  })
// stage nunca é definível pelo cliente na criação — todo lead nasce em RECEIVED.

export type CreateCrmLeadDTO = z.infer<typeof CreateCrmLeadSchema>

/** Entrada crua de qualquer canal (manual, API de integração, formulário
 * público). O `CrmLeadService.intake` valida com `CreateCrmLeadSchema` —
 * um único contrato para todos os canais. */
export type CrmLeadIntakeInput = z.input<typeof CreateCrmLeadSchema>

export const UpdateCrmLeadSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório').max(200).optional(),
  emails: z.array(z.email()).optional(),
  phones: z.array(PhoneField).optional(),
  company: z.string().max(200).optional(),
  jobTitle: z.string().max(150).optional(),
  city: z.string().max(100).optional(),
  state: z.string().max(2).optional(),
  segment: z.string().max(150).optional(),
  website: z.string().max(300).optional(),
  linkedin: z.string().max(300).optional(),
  source: CrmLeadOriginSchema.optional(),
  channel: z.string().max(100).optional(),
  campaign: z.string().max(150).optional(),
  // Nullable: a coluna é limpável na grade (envia null para desvincular).
  ownerId: z.string().nullable().optional(),
  // Editar à mão trava o valor contra a automação; `*Auto` devolve ao automático.
  score: z.number().int().min(0).max(1000).optional(),
  temperature: z.enum(['COLD', 'WARM', 'HOT', 'QUALIFIED']).optional(),
  scoreAuto: z.boolean().optional(),
  temperatureAuto: z.boolean().optional(),
})

export type UpdateCrmLeadDTO = z.infer<typeof UpdateCrmLeadSchema>

const DayKeySchema = z
  .string()
  .refine(isDayKey, 'Use uma data válida no formato AAAA-MM-DD')

export const ListCrmLeadsSchema = z
  .object({
    stage: CrmLeadStageEnum.optional(),
    ownerId: z.string().trim().min(1).max(MAX_OWNER_ID_LENGTH).optional(),
    from: DayKeySchema.optional(),
    to: DayKeySchema.optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'A data inicial deve ser anterior ou igual à final',
    path: ['from'],
  })

export type ListCrmLeadsDTO = z.infer<typeof ListCrmLeadsSchema>

export const ReorderCrmLeadsSchema = z.object({
  orderedIds: z.array(z.string()).min(1),
})

export type ReorderCrmLeadsDTO = z.infer<typeof ReorderCrmLeadsSchema>

// --- 01 Recebido -> 02 Em Contato / 02 -> 03 Qualificado ---

const CrmLeadContactChannelEnum = z.enum([
  'PHONE',
  'WHATSAPP',
  'EMAIL',
  'MEETING',
  'OTHER',
])

export const CrmLeadContactOutcomeEnum = z.enum(['ATTEMPTED', 'REACHED'])

export const RegisterCrmLeadContactAttemptSchema = z.object({
  contactedWith: z
    .string()
    .min(1, 'Informe com quem falou ou tentou falar')
    .max(200),
  channel: CrmLeadContactChannelEnum,
  outcome: CrmLeadContactOutcomeEnum.default('ATTEMPTED'),
  occurredAt: z.coerce.date().default(() => new Date()),
  note: z.string().max(2000).optional(),
})

export type RegisterCrmLeadContactAttemptDTO = z.infer<
  typeof RegisterCrmLeadContactAttemptSchema
>

export const SetCrmLeadInterestProductsSchema = z.object({
  productIds: z
    .array(z.string())
    .min(1, 'Selecione ao menos um produto/serviço'),
})

export type SetCrmLeadInterestProductsDTO = z.infer<
  typeof SetCrmLeadInterestProductsSchema
>

// --- 03 Lead Qualificado — gate de QUALIFIED -> OPPORTUNITY ---

export const UpsertCrmLeadQualificationSchema = z.object({
  expectedCloseAt: z.coerce.date().optional(),
  decisionMakerName: z
    .string()
    .min(1, 'Nome do decisor é obrigatório')
    .max(200),
  decisionMakerRole: z
    .string()
    .min(1, 'Cargo do decisor é obrigatório')
    .max(150),
})

export type UpsertCrmLeadQualificationDTO = z.infer<
  typeof UpsertCrmLeadQualificationSchema
>

// --- 04 Interesse/Oportunidade ---

const CrmLeadMeetingFormatEnum = z.enum(['IN_PERSON', 'ONLINE'])

export const RegisterCrmLeadMeetingSchema = z.object({
  scheduledAt: z.coerce.date(),
  format: CrmLeadMeetingFormatEnum,
  contactPersonId: z.string().optional(),
  contactPersonName: z.string().max(200).optional(),
  interestDetails: z
    .string()
    .min(1, 'Detalhe o interesse identificado')
    .max(2000),
  identifiedNeed: z
    .string()
    .min(1, 'Descreva a necessidade identificada')
    .max(2000),
})

export type RegisterCrmLeadMeetingDTO = z.infer<
  typeof RegisterCrmLeadMeetingSchema
>

export const CompleteCrmLeadMeetingSchema = z.object({
  completedAt: z.coerce.date().optional(),
})

export type CompleteCrmLeadMeetingDTO = z.infer<
  typeof CompleteCrmLeadMeetingSchema
>

// OPPORTUNITY -> PROPOSAL: a criação da proposta em si é a transição.
export const CreateCrmLeadProposalSchema = z.object({
  name: z.string().min(1, 'Nome da proposta é obrigatório').max(200),
  templateId: z.string().optional(),
  validUntil: z.coerce.date().optional(),
})

export type CreateCrmLeadProposalDTO = z.infer<
  typeof CreateCrmLeadProposalSchema
>

// --- 05 Proposta (inclui o Termômetro de Interesse) ---

const CrmLeadProposalFormatEnum = z.enum([
  'IN_PERSON',
  'ONLINE',
  'EMAIL',
  'OTHER',
])

export const CrmLeadInterestLevelEnum = z.enum([
  'VERY_LOW',
  'LOW',
  'MEDIUM',
  'HIGH',
  'VERY_HIGH',
])

export const RegisterCrmLeadProposalPresentationSchema = z.object({
  presentedAt: z.coerce.date(),
  format: CrmLeadProposalFormatEnum,
  amount: z.number().nonnegative(),
  interestLevel: CrmLeadInterestLevelEnum,
  interactionsCount: z.number().int().nonnegative().default(0),
  notes: z.string().max(2000).optional(),
})

export type RegisterCrmLeadProposalPresentationDTO = z.infer<
  typeof RegisterCrmLeadProposalPresentationSchema
>

// --- 06 Fechado/Encerrado ---

export const CloseCrmLeadWonSchema = z.object({
  contractSignedAt: z.coerce.date(),
  billingType: z.enum(['ONE_TIME', 'MONTHLY', 'YEARLY']),
  closedAmount: z.number().nonnegative(),
  contractSignedConfirmed: z.literal(true),
})

export type CloseCrmLeadWonDTO = z.infer<typeof CloseCrmLeadWonSchema>

/** The structured loss reason, shared by the close-lost and stage-move bodies. */
export const CrmLeadLossFields = {
  lossReason: z.enum(CRM_OPPORTUNITY_LOSS_REASONS, {
    error: 'Informe o motivo da perda',
  }),
  lossDetail: z
    .string()
    .trim()
    .max(1000, 'Os detalhes podem ter no máximo 1000 caracteres')
    .optional(),
  lossResumeAt: z.coerce.date().optional(),
}

export const CloseCrmLeadLostSchema = z.object(CrmLeadLossFields)

export type CloseCrmLeadLostDTO = z.infer<typeof CloseCrmLeadLostSchema>

// Reabre um lead perdido: volta para a etapa configurada em CrmSettings. O
// motivo é obrigatório — fica no histórico de reaberturas junto com o
// snapshot da perda desfeita.
export const ReopenCrmLeadSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, 'Informe o motivo da reabertura')
    .max(1000, 'O motivo pode ter no máximo 1000 caracteres'),
})

export type ReopenCrmLeadDTO = z.infer<typeof ReopenCrmLeadSchema>

// Movimento manual: vai para qualquer etapa, sem os gates dos registros. O
// motivo da perda é obrigatório ao marcar a venda como perdida e ignorado nas
// demais etapas.
export const MoveCrmLeadStageSchema = z
  .object({
    stage: CrmLeadStageEnum,
    lossReason: CrmLeadLossFields.lossReason.optional(),
    lossDetail: CrmLeadLossFields.lossDetail,
    lossResumeAt: CrmLeadLossFields.lossResumeAt,
  })
  .refine((value) => value.stage !== 'LOST' || value.lossReason, {
    path: ['lossReason'],
    message: 'Informe o motivo da perda',
  })

export type MoveCrmLeadStageDTO = z.infer<typeof MoveCrmLeadStageSchema>

const LeadRuleFieldEnum = z.enum([
  'name',
  'email',
  'phone',
  'company',
  'jobTitle',
  'source',
  'city',
])

const LeadRuleOperatorEnum = z.enum([
  'equals',
  'not_equals',
  'contains',
  'is_empty',
  'is_not_empty',
])

/**
 * Engagement events a scoring rule may award points for (newsletter bridge,
 * ADR 0054 phase 2). They are not lead fields: the points land when the
 * event happens to a lead linked to the person/e-mail, once per event
 * (`CrmLeadScoreEvent`). Only `newsletter_clicked` reads `value`, as an
 * optional "URL contains" filter. Routing rules never use them.
 */
export const CRM_LEAD_EVENT_RULE_FIELDS = LEAD_SIGNAL_KINDS
export type CrmLeadEventRuleField = (typeof CRM_LEAD_EVENT_RULE_FIELDS)[number]

const ScoringRuleFieldEnum = z.enum([
  ...LeadRuleFieldEnum.options,
  ...CRM_LEAD_EVENT_RULE_FIELDS,
])

export const CreateCrmLeadScoringRuleSchema = z.object({
  field: ScoringRuleFieldEnum,
  operator: LeadRuleOperatorEnum,
  value: z.string().max(200).optional(),
  points: z.number().int().default(0),
  active: z.boolean().default(true),
  /** `newsletter_opened` / `newsletter_clicked` only: also score the welcome
   * series e-mails (default on; ignored by the other fields). */
  includeWelcome: z.boolean().optional(),
})

export type CreateCrmLeadScoringRuleDTO = z.infer<
  typeof CreateCrmLeadScoringRuleSchema
>

export const UpdateCrmLeadScoringRuleSchema = z.object({
  field: ScoringRuleFieldEnum.optional(),
  operator: LeadRuleOperatorEnum.optional(),
  value: z.string().max(200).optional(),
  points: z.number().int().optional(),
  active: z.boolean().optional(),
  includeWelcome: z.boolean().optional(),
})

export type UpdateCrmLeadScoringRuleDTO = z.infer<
  typeof UpdateCrmLeadScoringRuleSchema
>

export const CreateCrmLeadRoutingRuleSchema = z.object({
  field: LeadRuleFieldEnum,
  operator: LeadRuleOperatorEnum,
  value: z.string().max(200).optional(),
  ownerId: z.string().min(1, 'Responsável é obrigatório'),
  active: z.boolean().default(true),
})

export type CreateCrmLeadRoutingRuleDTO = z.infer<
  typeof CreateCrmLeadRoutingRuleSchema
>

export const UpdateCrmLeadRoutingRuleSchema = z.object({
  field: LeadRuleFieldEnum.optional(),
  operator: LeadRuleOperatorEnum.optional(),
  value: z.string().max(200).optional(),
  ownerId: z.string().min(1).optional(),
  active: z.boolean().optional(),
})

export type UpdateCrmLeadRoutingRuleDTO = z.infer<
  typeof UpdateCrmLeadRoutingRuleSchema
>

/** `POST .../leads/[leadId]/whatsapp`: opens the conversation of a lead phone. */
export const OpenCrmLeadWhatsappSchema = z.object({
  phone: z.string().trim().min(1).max(30).optional(),
  connectionId: z.string().min(1).optional(),
  intent: z.enum(['whatsapp', 'call']).optional(),
})
export type OpenCrmLeadWhatsappDTO = z.infer<typeof OpenCrmLeadWhatsappSchema>
