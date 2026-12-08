import z from 'zod'

/**
 * Registry of the system triggers of the CRM workflows (automation engine).
 *
 * Each trigger is something that happens in the CRM and that a workflow can
 * start from: a message delivered or read, an e-mail opened, a link or button
 * clicked, a reply (or the lack of one), a lead score that moved, a commercial
 * interest, a proposal sent/accepted/declined, a goal reached, a contract near
 * its end. The registry is the single source of the id, the pt-BR label, the
 * entity the trigger is about, the payload the workflow receives and the
 * configuration the editor asks for. It must not import the workflow schema:
 * the schema imports it to build its trigger union.
 */

/* ============================ vocabularies ============================= */

export const CRM_TRIGGER_CHANNELS = ['WHATSAPP', 'EMAIL'] as const
export type CrmTriggerChannel = (typeof CRM_TRIGGER_CHANNELS)[number]

export const CRM_TRIGGER_SOURCES = [
  'campaign',
  'newsletter',
  'cadence',
  'chat',
  'email-log',
  'tracked-link',
  'document',
  'lead-intake',
  'system',
] as const
export type CrmTriggerSource = (typeof CRM_TRIGGER_SOURCES)[number]

export const CRM_TRIGGER_ENTITY_TYPES = [
  'lead',
  'person',
  'opportunity',
  'document',
  'goal',
  'contract',
  'message',
] as const
export type CrmTriggerEntityType = (typeof CRM_TRIGGER_ENTITY_TYPES)[number]

export const CRM_TRIGGER_WAIT_UNITS = ['minutes', 'hours', 'days'] as const
export type CrmTriggerWaitUnit = (typeof CRM_TRIGGER_WAIT_UNITS)[number]

export const CRM_TRIGGER_SCORE_OPERATORS = [
  'changed',
  'crossed-up',
  'crossed-down',
  'gte',
  'lte',
] as const
export type CrmTriggerScoreOperator =
  (typeof CRM_TRIGGER_SCORE_OPERATORS)[number]

export const CRM_TRIGGER_INTEREST_SIGNALS = [
  'product_interest',
  'info_requested',
  'price_requested',
  'demo_requested',
  'proposal_requested',
] as const
export type CrmTriggerInterestSignal =
  (typeof CRM_TRIGGER_INTEREST_SIGNALS)[number]

/* =========================== trigger kinds ============================= */

export const CRM_WORKFLOW_SYSTEM_TRIGGER_TYPES = [
  'message-delivered',
  'message-read',
  'email-opened',
  'link-clicked',
  'button-clicked',
  'message-replied',
  'no-response',
  'lead-score-changed',
  'commercial-interest-detected',
  'proposal-sent',
  'proposal-accepted',
  'proposal-declined',
  'goal-reached',
  'contract-expiring',
] as const
export type CrmWorkflowSystemTriggerType =
  (typeof CRM_WORKFLOW_SYSTEM_TRIGGER_TYPES)[number]

export function isSystemTriggerType(
  type: string,
): type is CrmWorkflowSystemTriggerType {
  return (CRM_WORKFLOW_SYSTEM_TRIGGER_TYPES as readonly string[]).includes(type)
}

/* =========================== config schemas ============================ */

const ChannelFilter = z.enum(CRM_TRIGGER_CHANNELS).optional()
const SourceFilter = z.enum(CRM_TRIGGER_SOURCES).optional()

const TriggerMessageDeliveredSchema = z.object({
  type: z.literal('message-delivered'),
  channel: ChannelFilter,
  source: SourceFilter,
})

const TriggerMessageReadSchema = z.object({
  type: z.literal('message-read'),
  channel: ChannelFilter,
  source: SourceFilter,
})

const TriggerEmailOpenedSchema = z.object({
  type: z.literal('email-opened'),
  source: SourceFilter,
})

const TriggerLinkClickedSchema = z.object({
  type: z.literal('link-clicked'),
  channel: ChannelFilter,
  source: SourceFilter,
  /** Only clicks on a URL containing this text (case-insensitive). */
  urlContains: z.string().trim().max(500).optional(),
})

const TriggerButtonClickedSchema = z.object({
  type: z.literal('button-clicked'),
  /** Only buttons whose label or payload contains this text. */
  buttonContains: z.string().trim().max(200).optional(),
})

const TriggerMessageRepliedSchema = z.object({
  type: z.literal('message-replied'),
  channel: ChannelFilter,
  source: SourceFilter,
})

const TriggerNoResponseSchema = z.object({
  type: z.literal('no-response'),
  waitAmount: z.number().int().min(1).max(100_000).default(24),
  waitUnit: z.enum(CRM_TRIGGER_WAIT_UNITS).default('hours'),
  /** Channel of the message sent; absent = any. */
  channel: ChannelFilter,
})

const TriggerLeadScoreChangedSchema = z.object({
  type: z.literal('lead-score-changed'),
  operator: z.enum(CRM_TRIGGER_SCORE_OPERATORS).default('changed'),
  /** Threshold of the operator; ignored by `changed`. */
  value: z.number().int().min(0).max(100_000).default(0),
})

const TriggerCommercialInterestSchema = z.object({
  type: z.literal('commercial-interest-detected'),
  signal: z.enum(CRM_TRIGGER_INTEREST_SIGNALS).optional(),
})

const TriggerProposalSentSchema = z.object({
  type: z.literal('proposal-sent'),
})

const TriggerProposalAcceptedSchema = z.object({
  type: z.literal('proposal-accepted'),
})

const TriggerProposalDeclinedSchema = z.object({
  type: z.literal('proposal-declined'),
})

const TriggerGoalReachedSchema = z.object({
  type: z.literal('goal-reached'),
  /** Metric of the goal (`CrmGoalMetric`); absent = any goal. */
  metric: z.string().trim().min(1).max(40).optional(),
})

const TriggerContractExpiringSchema = z.object({
  type: z.literal('contract-expiring'),
  daysBefore: z.number().int().min(1).max(365).default(30),
})

export const SYSTEM_TRIGGER_DATA_SCHEMAS = [
  TriggerMessageDeliveredSchema,
  TriggerMessageReadSchema,
  TriggerEmailOpenedSchema,
  TriggerLinkClickedSchema,
  TriggerButtonClickedSchema,
  TriggerMessageRepliedSchema,
  TriggerNoResponseSchema,
  TriggerLeadScoreChangedSchema,
  TriggerCommercialInterestSchema,
  TriggerProposalSentSchema,
  TriggerProposalAcceptedSchema,
  TriggerProposalDeclinedSchema,
  TriggerGoalReachedSchema,
  TriggerContractExpiringSchema,
] as const

export const SystemTriggerDataSchema = z.discriminatedUnion(
  'type',
  SYSTEM_TRIGGER_DATA_SCHEMAS,
)
export type SystemTriggerData = z.infer<typeof SystemTriggerDataSchema>

/* ============================== payload ================================ */

/**
 * Stable shape every system trigger hands to the workflow. `record` mirrors
 * the ids plus the kind specific `data`, so `{{trigger.record.leadId}}` works
 * like in the record triggers; `data` carries only the kind specific part.
 */
export type CrmWorkflowTriggerPayload = {
  event: CrmWorkflowSystemTriggerType
  workspaceId: string
  entityType: CrmTriggerEntityType
  entityId: string | null
  leadId: string | null
  personId: string | null
  channel: CrmTriggerChannel | null
  source: CrmTriggerSource | null
  /** Identifies the real-world event: the idempotency key per workflow. */
  refId: string
  occurredAt: string
  data: Record<string, unknown>
  record: Record<string, unknown>
}

export type CrmWorkflowTriggerPayloadInput = {
  workspaceId: string
  /** Id of the event (message, click, score event...). Makes the emit idempotent. */
  refId: string
  entityType?: CrmTriggerEntityType
  entityId?: string | null
  leadId?: string | null
  personId?: string | null
  /** Used only to find the lead/person when the ids are not known. */
  email?: string | null
  phone?: string | null
  channel?: CrmTriggerChannel | null
  source?: CrmTriggerSource | null
  occurredAt?: Date | string
  data?: Record<string, unknown>
}

export function buildTriggerPayload(
  kind: CrmWorkflowSystemTriggerType,
  input: CrmWorkflowTriggerPayloadInput,
): CrmWorkflowTriggerPayload {
  const entry = getSystemTriggerEntry(kind)
  const occurred =
    input.occurredAt instanceof Date
      ? input.occurredAt.toISOString()
      : (input.occurredAt ?? new Date().toISOString())
  const entityType = input.entityType ?? entry.entityType
  const entityId = input.entityId ?? null
  const leadId = input.leadId ?? null
  const personId = input.personId ?? null
  const data = input.data ?? {}
  return {
    event: kind,
    workspaceId: input.workspaceId,
    entityType,
    entityId,
    leadId,
    personId,
    channel: input.channel ?? null,
    source: input.source ?? null,
    refId: input.refId,
    occurredAt: occurred,
    data,
    record: { id: entityId ?? input.refId, leadId, personId, ...data },
  }
}

/** Idempotency key of an event for one workflow. */
export function triggerDedupeKey(
  kind: CrmWorkflowSystemTriggerType,
  refId: string,
): string {
  return `${kind}:${refId}`.slice(0, 300)
}

/* ============================== matching =============================== */

const includesText = (haystack: unknown, needle: string): boolean =>
  typeof haystack === 'string' &&
  haystack.toLowerCase().includes(needle.toLowerCase())

/** Does a score move satisfy the operator of a `lead-score-changed` trigger? */
export function scoreChangeMatches(
  config: { operator: CrmTriggerScoreOperator; value: number },
  change: { previous: number; next: number },
): boolean {
  if (change.previous === change.next) return false
  switch (config.operator) {
    case 'changed':
      return true
    case 'crossed-up':
      return change.previous < config.value && change.next >= config.value
    case 'crossed-down':
      return change.previous >= config.value && change.next < config.value
    case 'gte':
      return change.next >= config.value
    case 'lte':
      return change.next <= config.value
  }
}

/**
 * Do the filters of the workflow's trigger accept this event? Triggers with no
 * filter always match. A `no-response` and a `contract-expiring` event is
 * decided by its scan, so only the channel is checked here.
 */
export function matchesSystemTrigger(
  config: SystemTriggerData,
  payload: CrmWorkflowTriggerPayload,
): boolean {
  if (config.type !== payload.event) return false
  if ('channel' in config && config.channel) {
    if (payload.channel !== config.channel) return false
  }
  if ('source' in config && config.source) {
    if (payload.source !== config.source) return false
  }
  const data = payload.data
  switch (config.type) {
    case 'link-clicked':
      return config.urlContains
        ? includesText(data.url, config.urlContains)
        : true
    case 'button-clicked':
      return config.buttonContains
        ? includesText(data.buttonText, config.buttonContains) ||
            includesText(data.buttonPayload, config.buttonContains)
        : true
    case 'lead-score-changed':
      return scoreChangeMatches(config, {
        previous: Number(data.previousScore),
        next: Number(data.newScore),
      })
    case 'commercial-interest-detected':
      return config.signal
        ? Array.isArray(data.signals) && data.signals.includes(config.signal)
        : true
    case 'goal-reached':
      return config.metric ? data.metric === config.metric : true
    default:
      return true
  }
}

const WAIT_UNIT_MS: Record<CrmTriggerWaitUnit, number> = {
  minutes: 60_000,
  hours: 3_600_000,
  days: 86_400_000,
}

export function triggerWaitMs(config: {
  waitAmount: number
  waitUnit: CrmTriggerWaitUnit
}): number {
  return config.waitAmount * WAIT_UNIT_MS[config.waitUnit]
}

/* ============================== registry =============================== */

export type TriggerConfigField = {
  name: string
  label: string
  kind: 'select' | 'number' | 'text'
  required: boolean
  hint?: string
  placeholder?: string
  min?: number
  max?: number
  options?: { value: string; label: string }[]
}

export type TriggerPayloadField = { path: string; label: string }

export type TriggerFamily = 'message' | 'engagement' | 'sales' | 'monitoring'

export type CrmWorkflowTriggerEntry = {
  /** Registry id: the trigger kind, except for the reused `lead-created`. */
  id: string
  /** Value of the workflow trigger `type` this entry stores. */
  kind: CrmWorkflowSystemTriggerType | 'record-is-created'
  label: string
  description: string
  entityType: CrmTriggerEntityType
  family: TriggerFamily
  /** How it fires: `existing` = already emitted by the record events. */
  emission: 'event' | 'scan' | 'existing'
  configFields: TriggerConfigField[]
  /** Trigger data the picker starts from. */
  defaultData: Record<string, unknown>
  payloadFields: TriggerPayloadField[]
}

const CHANNEL_OPTIONS = [
  { value: '', label: 'Qualquer canal' },
  { value: 'WHATSAPP', label: 'WhatsApp' },
  { value: 'EMAIL', label: 'E-mail' },
]

const SOURCE_OPTIONS = [
  { value: '', label: 'Qualquer origem' },
  { value: 'campaign', label: 'Campanha' },
  { value: 'newsletter', label: 'Newsletter' },
  { value: 'cadence', label: 'Cadência' },
  { value: 'chat', label: 'Conversa' },
  { value: 'email-log', label: 'E-mail do CRM' },
  { value: 'tracked-link', label: 'Link rastreado' },
]

const channelField: TriggerConfigField = {
  name: 'channel',
  label: 'Canal',
  kind: 'select',
  required: false,
  options: CHANNEL_OPTIONS,
}

const sourceField: TriggerConfigField = {
  name: 'source',
  label: 'Origem',
  kind: 'select',
  required: false,
  options: SOURCE_OPTIONS,
}

const BASE_PAYLOAD_FIELDS: TriggerPayloadField[] = [
  { path: 'trigger.payload.workspaceId', label: 'Workspace' },
  { path: 'trigger.payload.entityType', label: 'Tipo do registro' },
  { path: 'trigger.payload.entityId', label: 'Id do registro' },
  { path: 'trigger.payload.leadId', label: 'Lead (quando conhecido)' },
  { path: 'trigger.payload.personId', label: 'Pessoa (quando conhecida)' },
  { path: 'trigger.payload.channel', label: 'Canal' },
  { path: 'trigger.payload.refId', label: 'Id do evento' },
  { path: 'trigger.payload.occurredAt', label: 'Quando aconteceu' },
]

const payloadFields = (extra: TriggerPayloadField[] = []) => [
  ...BASE_PAYLOAD_FIELDS,
  ...extra,
]

const SYSTEM_ENTRIES: Record<
  CrmWorkflowSystemTriggerType,
  Omit<CrmWorkflowTriggerEntry, 'id' | 'kind' | 'defaultData'> & {
    defaultData?: Record<string, unknown>
  }
> = {
  'message-delivered': {
    label: 'Mensagem entregue',
    description:
      'A mensagem chegou ao contato: WhatsApp entregue, e-mail entregue (campanha, newsletter ou cadência).',
    entityType: 'message',
    family: 'message',
    emission: 'event',
    configFields: [channelField, sourceField],
    payloadFields: payloadFields([
      { path: 'trigger.payload.data.messageId', label: 'Id da mensagem' },
      { path: 'trigger.payload.data.campaignId', label: 'Campanha' },
    ]),
  },
  'message-read': {
    label: 'Mensagem visualizada',
    description: 'O contato leu a mensagem enviada pelo WhatsApp.',
    entityType: 'message',
    family: 'message',
    emission: 'event',
    configFields: [channelField, sourceField],
    payloadFields: payloadFields([
      { path: 'trigger.payload.data.messageId', label: 'Id da mensagem' },
    ]),
  },
  'email-opened': {
    label: 'E-mail aberto',
    description:
      'O contato abriu um e-mail de campanha, newsletter ou cadência.',
    entityType: 'message',
    family: 'engagement',
    emission: 'event',
    configFields: [sourceField],
    payloadFields: payloadFields([
      { path: 'trigger.payload.data.messageId', label: 'Id do e-mail' },
      { path: 'trigger.payload.data.subject', label: 'Assunto' },
    ]),
  },
  'link-clicked': {
    label: 'Link clicado',
    description:
      'O contato clicou em um link de campanha, newsletter, cadência ou link rastreado.',
    entityType: 'message',
    family: 'engagement',
    emission: 'event',
    configFields: [
      channelField,
      sourceField,
      {
        name: 'urlContains',
        label: 'O endereço contém (opcional)',
        kind: 'text',
        required: false,
        placeholder: 'Ex.: /precos',
      },
    ],
    payloadFields: payloadFields([
      { path: 'trigger.payload.data.url', label: 'Endereço clicado' },
    ]),
  },
  'button-clicked': {
    label: 'Botão acionado',
    description:
      'O contato tocou em um botão (modelo, resposta rápida ou mensagem interativa) do WhatsApp.',
    entityType: 'message',
    family: 'engagement',
    emission: 'event',
    configFields: [
      {
        name: 'buttonContains',
        label: 'O botão contém (opcional)',
        kind: 'text',
        required: false,
        placeholder: 'Ex.: Quero saber mais',
        hint: 'Compara com o texto ou o código do botão.',
      },
    ],
    payloadFields: payloadFields([
      { path: 'trigger.payload.data.buttonText', label: 'Texto do botão' },
      { path: 'trigger.payload.data.buttonPayload', label: 'Código do botão' },
      { path: 'trigger.payload.data.conversationId', label: 'Conversa' },
    ]),
  },
  'message-replied': {
    label: 'Mensagem respondida',
    description:
      'O contato respondeu: mensagem recebida no WhatsApp, resposta de e-mail sincronizada ou resposta a uma cadência.',
    entityType: 'message',
    family: 'message',
    emission: 'event',
    configFields: [channelField, sourceField],
    payloadFields: payloadFields([
      { path: 'trigger.payload.data.text', label: 'Texto da resposta' },
      { path: 'trigger.payload.data.conversationId', label: 'Conversa' },
    ]),
  },
  'no-response': {
    label: 'Ausência de resposta no prazo',
    description:
      'Uma mensagem enviada ficou sem resposta durante o prazo configurado.',
    entityType: 'message',
    family: 'monitoring',
    emission: 'scan',
    configFields: [
      {
        name: 'waitAmount',
        label: 'Esperar por',
        kind: 'number',
        required: true,
        min: 1,
        max: 100000,
      },
      {
        name: 'waitUnit',
        label: 'Unidade',
        kind: 'select',
        required: true,
        options: [
          { value: 'minutes', label: 'Minutos' },
          { value: 'hours', label: 'Horas' },
          { value: 'days', label: 'Dias' },
        ],
      },
      channelField,
    ],
    defaultData: { waitAmount: 24, waitUnit: 'hours' },
    payloadFields: payloadFields([
      { path: 'trigger.payload.data.sentAt', label: 'Enviada em' },
      {
        path: 'trigger.payload.data.waitedMinutes',
        label: 'Minutos de espera',
      },
      { path: 'trigger.payload.data.messageId', label: 'Id da mensagem' },
    ]),
  },
  'lead-score-changed': {
    label: 'Alteração de pontuação',
    description: 'A pontuação de um lead mudou ou cruzou um limite.',
    entityType: 'lead',
    family: 'sales',
    emission: 'event',
    configFields: [
      {
        name: 'operator',
        label: 'Quando',
        kind: 'select',
        required: true,
        options: [
          { value: 'changed', label: 'Qualquer alteração' },
          { value: 'crossed-up', label: 'Passar a ter pelo menos' },
          { value: 'crossed-down', label: 'Cair abaixo de' },
          { value: 'gte', label: 'Está com pelo menos' },
          { value: 'lte', label: 'Está com no máximo' },
        ],
      },
      {
        name: 'value',
        label: 'Pontos',
        kind: 'number',
        required: false,
        min: 0,
        max: 100000,
        hint: 'Ignorado em "Qualquer alteração".',
      },
    ],
    defaultData: { operator: 'changed', value: 0 },
    payloadFields: payloadFields([
      {
        path: 'trigger.payload.data.previousScore',
        label: 'Pontuação anterior',
      },
      { path: 'trigger.payload.data.newScore', label: 'Nova pontuação' },
      { path: 'trigger.payload.data.delta', label: 'Diferença' },
    ]),
  },
  'commercial-interest-detected': {
    label: 'Interesse comercial identificado',
    description:
      'O WhatsApp (ou a IA) leu na conversa interesse, pedido de preço, demonstração ou proposta.',
    entityType: 'lead',
    family: 'sales',
    emission: 'event',
    configFields: [
      {
        name: 'signal',
        label: 'Sinal',
        kind: 'select',
        required: false,
        options: [
          { value: '', label: 'Qualquer sinal de interesse' },
          { value: 'product_interest', label: 'Interesse no produto' },
          { value: 'info_requested', label: 'Pediu informações' },
          { value: 'price_requested', label: 'Pediu preço' },
          { value: 'demo_requested', label: 'Pediu demonstração' },
          { value: 'proposal_requested', label: 'Pediu proposta' },
        ],
      },
    ],
    payloadFields: payloadFields([
      { path: 'trigger.payload.data.signals', label: 'Sinais lidos' },
      { path: 'trigger.payload.data.excerpt', label: 'Trecho da mensagem' },
    ]),
  },
  'proposal-sent': {
    label: 'Proposta enviada',
    description: 'Uma proposta (documento) foi enviada ao cliente.',
    entityType: 'document',
    family: 'sales',
    emission: 'event',
    configFields: [],
    payloadFields: payloadFields([
      { path: 'trigger.payload.data.title', label: 'Título da proposta' },
      { path: 'trigger.payload.data.opportunityId', label: 'Oportunidade' },
    ]),
  },
  'proposal-accepted': {
    label: 'Proposta aceita',
    description: 'O cliente aceitou a proposta pelo link público.',
    entityType: 'document',
    family: 'sales',
    emission: 'event',
    configFields: [],
    payloadFields: payloadFields([
      { path: 'trigger.payload.data.title', label: 'Título da proposta' },
      { path: 'trigger.payload.data.readerName', label: 'Quem aceitou' },
      { path: 'trigger.payload.data.totalValue', label: 'Valor total' },
    ]),
  },
  'proposal-declined': {
    label: 'Proposta recusada',
    description: 'O cliente recusou a proposta pelo link público.',
    entityType: 'document',
    family: 'sales',
    emission: 'event',
    configFields: [],
    payloadFields: payloadFields([
      { path: 'trigger.payload.data.title', label: 'Título da proposta' },
      { path: 'trigger.payload.data.readerName', label: 'Quem recusou' },
      { path: 'trigger.payload.data.reason', label: 'Motivo' },
    ]),
  },
  'goal-reached': {
    label: 'Meta atingida',
    description: 'Uma meta de vendas chegou a 100% no período.',
    entityType: 'goal',
    family: 'sales',
    emission: 'event',
    configFields: [
      {
        name: 'metric',
        label: 'Métrica (opcional)',
        kind: 'text',
        required: false,
        placeholder: 'Ex.: WON_VALUE',
        hint: 'Vazio = qualquer meta.',
      },
    ],
    payloadFields: payloadFields([
      { path: 'trigger.payload.data.metric', label: 'Métrica' },
      { path: 'trigger.payload.data.target', label: 'Alvo' },
      { path: 'trigger.payload.data.pct', label: 'Percentual atingido' },
      { path: 'trigger.payload.data.ownerUserId', label: 'Responsável' },
    ]),
  },
  'contract-expiring': {
    label: 'Contrato próximo do vencimento',
    description:
      'Um contrato de cliente termina em até o número de dias configurado.',
    entityType: 'contract',
    family: 'monitoring',
    emission: 'scan',
    configFields: [
      {
        name: 'daysBefore',
        label: 'Dias antes do vencimento',
        kind: 'number',
        required: true,
        min: 1,
        max: 365,
      },
    ],
    defaultData: { daysBefore: 30 },
    payloadFields: payloadFields([
      { path: 'trigger.payload.data.customerId', label: 'Cliente' },
      { path: 'trigger.payload.data.contractName', label: 'Contrato' },
      { path: 'trigger.payload.data.endDate', label: 'Data de término' },
      { path: 'trigger.payload.data.daysLeft', label: 'Dias restantes' },
    ]),
  },
}

/** pt-BR label of each system trigger, for the run history and the editor. */
export const SYSTEM_TRIGGER_LABELS = Object.fromEntries(
  CRM_WORKFLOW_SYSTEM_TRIGGER_TYPES.map((kind) => [
    kind,
    SYSTEM_ENTRIES[kind].label,
  ]),
) as Record<CrmWorkflowSystemTriggerType, string>

const LEAD_CREATED_ENTRY: CrmWorkflowTriggerEntry = {
  id: 'lead-created',
  kind: 'record-is-created',
  label: 'Novo lead cadastrado',
  description:
    'Um lead entrou no CRM: formulário, importação, integração, WhatsApp ou cadastro manual.',
  entityType: 'lead',
  family: 'sales',
  emission: 'existing',
  configFields: [],
  defaultData: { entity: 'lead' },
  payloadFields: [
    { path: 'trigger.record.id', label: 'Id do lead' },
    { path: 'trigger.record.name', label: 'Nome' },
    { path: 'trigger.record.emails', label: 'E-mails' },
    { path: 'trigger.record.phones', label: 'Telefones' },
    { path: 'trigger.record.source', label: 'Origem' },
  ],
}

function systemEntry(
  kind: CrmWorkflowSystemTriggerType,
): CrmWorkflowTriggerEntry {
  const { defaultData, ...rest } = SYSTEM_ENTRIES[kind]
  return { id: kind, kind, defaultData: defaultData ?? {}, ...rest }
}

/** Every trigger the editor offers, in the order of the picker. */
export const CRM_WORKFLOW_TRIGGER_REGISTRY: readonly CrmWorkflowTriggerEntry[] =
  [LEAD_CREATED_ENTRY, ...CRM_WORKFLOW_SYSTEM_TRIGGER_TYPES.map(systemEntry)]

export function getSystemTriggerEntry(
  kind: CrmWorkflowSystemTriggerType,
): CrmWorkflowTriggerEntry {
  return systemEntry(kind)
}

export function findTriggerEntry(
  id: string,
): CrmWorkflowTriggerEntry | undefined {
  return CRM_WORKFLOW_TRIGGER_REGISTRY.find((entry) => entry.id === id)
}

/** The registry entry a stored trigger belongs to (for labels in the editor). */
export function findTriggerEntryForData(data: {
  type: string
  entity?: string
}): CrmWorkflowTriggerEntry | undefined {
  if (data.type === 'record-is-created' && data.entity === 'lead') {
    return LEAD_CREATED_ENTRY
  }
  return isSystemTriggerType(data.type) ? systemEntry(data.type) : undefined
}

/** Starting trigger data of an entry, ready to store in the workflow. */
export function defaultTriggerDataFor(
  entry: CrmWorkflowTriggerEntry,
): Record<string, unknown> {
  return { type: entry.kind, ...entry.defaultData }
}
