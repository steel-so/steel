/**
 * Catalog of the unified CRM notifications: the 12 kinds a user can see,
 * mute and a manager can limit. Pure (no I/O) so the service, the settings
 * screen and the tests read the same table.
 *
 * Every entry carries the pt-BR copy (`template`), the deep link, the
 * severity, who receives it by default, the default channels and the dedupe
 * window. `notificationKind` is the `NotificationKind` enum value stored on
 * the in-app row, which is what the inbox filters on.
 */

export const CRM_NOTIFICATION_KIND_IDS = [
  'LEAD_ASSIGNED',
  'LEAD_QUALIFIED',
  'OPPORTUNITY_CREATED',
  'COMMERCIAL_INTEREST_AI',
  'STAGE_AUTO_CHANGED',
  'LEAD_REPLIED',
  'PROPOSAL_PENDING',
  'FOLLOWUP_OVERDUE',
  'SALE_WON',
  'GOAL_DEADLINE_NEAR',
  'GOAL_REACHED',
  'GOAL_PROGRESS',
  'GOAL_AT_RISK',
  'CONTRACT_EXPIRING',
] as const

export type CrmNotificationKindId = (typeof CRM_NOTIFICATION_KIND_IDS)[number]

export type CrmNotificationSeverity =
  | 'info'
  | 'success'
  | 'warning'
  | 'critical'

/** Who a kind goes to. `EXPLICIT` = the ids the producer passes in. */
export type CrmRecipientRule =
  | 'OWNER'
  | 'ASSIGNEE'
  | 'APPROVER'
  | 'MANAGERS'
  | 'EXPLICIT'

export interface CrmNotificationChannels {
  inApp: boolean
  email: boolean
}

export interface CrmNotificationCopy {
  title: string
  body: string
  /** Path inside the workspace; the service prefixes the slug. */
  path: string
}

interface BasePayload {
  /** Who caused the event: never notified about their own action. */
  actorId?: string | null
  /** Extra recipients, used by the `EXPLICIT` rule (goals). */
  recipientIds?: string[]
}

/** Copy computed by the producer, for notices whose text depends on the recipient. */
export interface CrmNotificationText {
  title: string
  body: string
}

export interface CrmNotificationPayloads {
  LEAD_ASSIGNED: BasePayload & {
    leadId: string
    leadName: string
    ownerId: string | null | undefined
    /** The owner came from the routing rules on intake. */
    routed?: boolean
  }
  LEAD_QUALIFIED: BasePayload & {
    leadId: string
    leadName: string
    ownerId: string | null | undefined
    score?: number | null
  }
  OPPORTUNITY_CREATED: BasePayload & {
    opportunityId: string
    name: string
    ownerId: string | null | undefined
    amountLabel?: string | null
  }
  COMMERCIAL_INTEREST_AI: BasePayload & {
    leadId: string
    leadName: string
    ownerId: string | null | undefined
    /** The message that triggered the signal. */
    snippet: string
    channel?: 'WHATSAPP' | 'EMAIL'
    /** Message id: one notice per message. */
    messageId: string
    /**
     * Set when the lead is Lost by an automatic refusal and asked for price or
     * a demo again: local day of the message. The notice carries no excerpt and
     * is sent once per lead and day.
     */
    lostLeadDay?: string
  }
  STAGE_AUTO_CHANGED: BasePayload & {
    leadId: string
    leadName: string
    ownerId: string | null | undefined
    fromStageLabel: string
    toStageLabel: string
    reason?: string | null
    /** Id of the stage-history entry the "Reverter" link undoes. */
    historyId: string
  }
  LEAD_REPLIED: BasePayload & {
    leadId: string
    leadName: string
    ownerId: string | null | undefined
    channel: 'WHATSAPP' | 'EMAIL'
    messageId: string
    snippet?: string | null
  }
  PROPOSAL_PENDING: BasePayload & {
    documentId: string
    title: string
    ownerId: string | null | undefined
    approverId?: string | null
    reason: 'NO_ANSWER' | 'AWAITING_APPROVAL'
    /** Days since the proposal was sent (NO_ANSWER). */
    days?: number
  }
  FOLLOWUP_OVERDUE: BasePayload & {
    taskId: string
    title: string
    assigneeId: string | null | undefined
    dueDate: Date
  }
  SALE_WON: BasePayload & {
    leadId: string
    name: string
    ownerId: string | null | undefined
    amountLabel?: string | null
  }
  GOAL_DEADLINE_NEAR: BasePayload & {
    goalId: string
    name: string
    ownerId?: string | null
    daysLeft: number
    progressPercent?: number | null
    /** Distinguishes the periods of a recurring goal. */
    periodKey?: string
  }
  GOAL_REACHED: BasePayload & {
    goalId: string
    name: string
    ownerId?: string | null
    periodKey?: string
    text?: CrmNotificationText
  }
  GOAL_PROGRESS: BasePayload & {
    goalId: string
    name: string
    ownerId?: string | null
    /** Period start in ms: one notice per goal, period and threshold. */
    periodKey: string
    threshold: number
    text?: CrmNotificationText
  }
  GOAL_AT_RISK: BasePayload & {
    goalId: string
    name: string
    ownerId?: string | null
    periodKey: string
    text?: CrmNotificationText
  }
  CONTRACT_EXPIRING: BasePayload & {
    contractId: string
    contractName: string
    customerName: string
    ownerId: string | null | undefined
    body: string
    /** End of the term being warned about: a renewed term warns again. */
    termEnd: Date
    /** Notice window (90, 60, 30, 7, EXPIRED, ALERT): one notice per window. */
    window: string
    /** Workspace path of the screen; defaults to the customer renewals. */
    path?: string
  }
}

export type CrmNotificationPayload<K extends CrmNotificationKindId> =
  CrmNotificationPayloads[K]

/** Dedupe window: `once` = forever, otherwise a bucket length in ms. */
export type CrmDedupeWindow = 'once' | { ms: number }

export interface CrmNotificationDefinition<
  K extends CrmNotificationKindId = CrmNotificationKindId,
> {
  id: K
  label: string
  description: string
  /** `NotificationKind` value of the in-app row. */
  notificationKind: string
  severity: CrmNotificationSeverity
  /** Urgent kinds ignore the quiet hours. */
  urgent: boolean
  defaultChannels: CrmNotificationChannels
  defaultRecipients: readonly CrmRecipientRule[]
  dedupeWindow: CrmDedupeWindow
  /** The entity the dedupe ledger counts (one notice per entity). */
  entityId: (payload: CrmNotificationPayloads[K]) => string
  /** Extra discriminator of the dedupe key (new owner, due date, period). */
  dedupeSuffix?: (payload: CrmNotificationPayloads[K]) => string
  template: (payload: CrmNotificationPayloads[K]) => CrmNotificationCopy
}

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** `1 dia`, `3 dias`: Portuguese plural by count. */
export function pluralize(count: number, singular: string, plural: string) {
  return `${count} ${Math.abs(count) === 1 ? singular : plural}`
}

/** Flattens and truncates free text for a notification body. */
export function snippetOf(text: string, max = 140): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

const leadPath = (id: string) => `/crm/leads?record=${id}`
const opportunityPath = (id: string) => `/crm/opportunities?record=${id}`
const taskPath = (id: string) => `/crm/tasks?record=${id}`
const documentPath = (id: string) => `/crm/documents/${id}`
const goalPath = (id: string) => `/crm/goals?record=${id}`

const CHANNEL_LABEL = { WHATSAPP: 'WhatsApp', EMAIL: 'e-mail' } as const

function define<K extends CrmNotificationKindId>(
  definition: CrmNotificationDefinition<K>,
): CrmNotificationDefinition<K> {
  return definition
}

export const CRM_NOTIFICATION_CATALOG: {
  [K in CrmNotificationKindId]: CrmNotificationDefinition<K>
} = {
  LEAD_ASSIGNED: define({
    id: 'LEAD_ASSIGNED',
    label: 'Novo lead atribuído',
    description: 'Um lead passou a ser seu, na entrada ou por reatribuição.',
    notificationKind: 'CRM_LEAD_ASSIGNED',
    severity: 'info',
    urgent: false,
    defaultChannels: { inApp: true, email: false },
    defaultRecipients: ['OWNER'],
    dedupeWindow: { ms: 5 * MINUTE },
    entityId: (p) => p.leadId,
    template: (p) => ({
      title: `Lead atribuído a você: ${p.leadName}`,
      body: p.routed
        ? 'Um novo lead entrou e foi distribuído para você pelas regras de roteamento.'
        : 'Você agora é o responsável por este lead.',
      path: leadPath(p.leadId),
    }),
  }),
  LEAD_QUALIFIED: define({
    id: 'LEAD_QUALIFIED',
    label: 'Lead qualificado',
    description: 'Um lead chegou à etapa Qualificado (responsável e gestores).',
    notificationKind: 'CRM_LEAD_QUALIFIED',
    severity: 'success',
    urgent: false,
    defaultChannels: { inApp: true, email: false },
    defaultRecipients: ['OWNER', 'MANAGERS'],
    dedupeWindow: 'once',
    entityId: (p) => p.leadId,
    template: (p) => ({
      title: `Lead qualificado: ${p.leadName}`,
      body:
        p.score != null
          ? `O lead foi qualificado com pontuação ${p.score}. Hora de avançar a conversa.`
          : 'O lead foi qualificado. Hora de avançar a conversa.',
      path: leadPath(p.leadId),
    }),
  }),
  OPPORTUNITY_CREATED: define({
    id: 'OPPORTUNITY_CREATED',
    label: 'Oportunidade criada',
    description: 'Uma nova oportunidade foi aberta em seu nome.',
    notificationKind: 'CRM_OPPORTUNITY_CREATED',
    severity: 'info',
    urgent: false,
    defaultChannels: { inApp: true, email: false },
    defaultRecipients: ['OWNER'],
    dedupeWindow: 'once',
    entityId: (p) => p.opportunityId,
    template: (p) => ({
      title: `Nova oportunidade: ${p.name}`,
      body: p.amountLabel
        ? `Uma oportunidade de ${p.amountLabel} foi criada para você.`
        : 'Uma oportunidade foi criada para você.',
      path: opportunityPath(p.opportunityId),
    }),
  }),
  COMMERCIAL_INTEREST_AI: define({
    id: 'COMMERCIAL_INTEREST_AI',
    label: 'Interesse comercial identificado pela IA',
    description: 'A IA encontrou sinal de compra numa mensagem de um lead seu.',
    notificationKind: 'CRM_COMMERCIAL_INTEREST_AI',
    severity: 'warning',
    urgent: true,
    defaultChannels: { inApp: true, email: false },
    defaultRecipients: ['OWNER'],
    dedupeWindow: 'once',
    entityId: (p) =>
      p.lostLeadDay ? `lost:${p.leadId}:${p.lostLeadDay}` : p.messageId,
    template: (p) =>
      p.lostLeadDay
        ? {
            title: `Lead perdido voltou a pedir preço/demo: ${p.leadName}`,
            body: 'O lead segue como Perdido. Abra o lead e reabra se fizer sentido retomar.',
            path: leadPath(p.leadId),
          }
        : {
            title: `Interesse comercial: ${p.leadName}`,
            body: `A IA viu sinal de compra${
              p.channel ? ` no ${CHANNEL_LABEL[p.channel]}` : ''
            }: “${snippetOf(p.snippet)}”`,
            path: leadPath(p.leadId),
          },
  }),
  STAGE_AUTO_CHANGED: define({
    id: 'STAGE_AUTO_CHANGED',
    label: 'Etapa alterada automaticamente',
    description:
      'Um lead mudou de etapa sem ação humana. O aviso traz o link para reverter.',
    notificationKind: 'CRM_STAGE_AUTO_CHANGED',
    severity: 'info',
    urgent: false,
    defaultChannels: { inApp: true, email: false },
    defaultRecipients: ['OWNER'],
    dedupeWindow: 'once',
    entityId: (p) => p.historyId,
    template: (p) => ({
      title: `Etapa alterada automaticamente: ${p.leadName}`,
      body: `De ${p.fromStageLabel} para ${p.toStageLabel}${
        p.reason ? ` (${p.reason})` : ''
      }. Se não faz sentido, use Reverter.`,
      path: `${leadPath(p.leadId)}&revert=${p.historyId}`,
    }),
  }),
  LEAD_REPLIED: define({
    id: 'LEAD_REPLIED',
    label: 'Lead respondeu',
    description: 'Um lead seu respondeu por WhatsApp ou e-mail.',
    notificationKind: 'CRM_LEAD_REPLIED',
    severity: 'warning',
    urgent: true,
    defaultChannels: { inApp: true, email: false },
    defaultRecipients: ['OWNER'],
    dedupeWindow: 'once',
    entityId: (p) => p.messageId,
    template: (p) => ({
      title: `${p.leadName} respondeu`,
      body: p.snippet
        ? `Resposta por ${CHANNEL_LABEL[p.channel]}: “${snippetOf(p.snippet)}”`
        : `O lead respondeu por ${CHANNEL_LABEL[p.channel]}.`,
      path: leadPath(p.leadId),
    }),
  }),
  PROPOSAL_PENDING: define({
    id: 'PROPOSAL_PENDING',
    label: 'Proposta pendente',
    description:
      'Proposta enviada ou vista sem resposta há alguns dias, ou aguardando aprovação.',
    notificationKind: 'CRM_PROPOSAL_PENDING',
    severity: 'warning',
    urgent: false,
    defaultChannels: { inApp: true, email: true },
    defaultRecipients: ['OWNER', 'APPROVER'],
    dedupeWindow: { ms: 7 * DAY },
    entityId: (p) => p.documentId,
    dedupeSuffix: (p) => p.reason,
    template: (p) => ({
      title: `Proposta pendente: ${p.title}`,
      body:
        p.reason === 'AWAITING_APPROVAL'
          ? 'Esta proposta está aguardando aprovação.'
          : `Sem resposta do cliente há ${pluralize(p.days ?? 0, 'dia', 'dias')}. Vale um follow-up.`,
      path: documentPath(p.documentId),
    }),
  }),
  FOLLOWUP_OVERDUE: define({
    id: 'FOLLOWUP_OVERDUE',
    label: 'Follow-up atrasado',
    description: 'Uma tarefa de follow-up passou do prazo.',
    notificationKind: 'CRM_TASK_DUE',
    severity: 'warning',
    urgent: false,
    defaultChannels: { inApp: true, email: false },
    defaultRecipients: ['ASSIGNEE'],
    dedupeWindow: 'once',
    entityId: (p) => p.taskId,
    // A rescheduled task is reminded again for the new date, only once.
    dedupeSuffix: (p) => p.dueDate.toISOString(),
    template: (p) => ({
      title: `Tarefa atrasada: ${p.title}`,
      body: 'O prazo desta tarefa já passou.',
      path: taskPath(p.taskId),
    }),
  }),
  SALE_WON: define({
    id: 'SALE_WON',
    label: 'Venda realizada',
    description: 'Um negócio foi fechado como ganho (responsável e gestores).',
    notificationKind: 'CRM_SALE_WON',
    severity: 'success',
    urgent: false,
    defaultChannels: { inApp: true, email: true },
    defaultRecipients: ['OWNER', 'MANAGERS'],
    dedupeWindow: 'once',
    entityId: (p) => p.leadId,
    template: (p) => ({
      title: `Venda realizada: ${p.name}`,
      body: p.amountLabel
        ? `O negócio de ${p.amountLabel} foi fechado como ganho.`
        : 'O lead foi fechado como ganho e convertido em pessoa.',
      path: leadPath(p.leadId),
    }),
  }),
  GOAL_DEADLINE_NEAR: define({
    id: 'GOAL_DEADLINE_NEAR',
    label: 'Prazo de meta próximo do fim',
    description: 'Uma meta de vendas está perto de encerrar.',
    notificationKind: 'CRM_GOAL_DEADLINE_NEAR',
    severity: 'warning',
    urgent: false,
    defaultChannels: { inApp: true, email: false },
    defaultRecipients: ['OWNER', 'EXPLICIT'],
    dedupeWindow: { ms: DAY },
    entityId: (p) => p.goalId,
    dedupeSuffix: (p) => p.periodKey ?? '',
    template: (p) => ({
      title: `Meta perto de encerrar: ${p.name}`,
      body: `${
        p.daysLeft <= 0
          ? 'A meta encerra hoje'
          : `${p.daysLeft === 1 ? 'Falta' : 'Faltam'} ${pluralize(p.daysLeft, 'dia', 'dias')} para a meta encerrar`
      }${
        p.progressPercent != null
          ? `, com ${Math.round(p.progressPercent)}% atingido.`
          : '.'
      }`,
      path: goalPath(p.goalId),
    }),
  }),
  GOAL_REACHED: define({
    id: 'GOAL_REACHED',
    label: 'Meta atingida',
    description: 'Uma meta de vendas foi batida.',
    notificationKind: 'CRM_GOAL_REACHED',
    severity: 'success',
    urgent: false,
    defaultChannels: { inApp: true, email: true },
    defaultRecipients: ['OWNER', 'EXPLICIT'],
    dedupeWindow: 'once',
    entityId: (p) => p.goalId,
    dedupeSuffix: (p) => p.periodKey ?? '',
    template: (p) => ({
      title: p.text?.title ?? `Meta atingida: ${p.name}`,
      body: p.text ? p.text.body : 'Parabéns! A meta foi batida.',
      path: goalPath(p.goalId),
    }),
  }),
  GOAL_PROGRESS: define({
    id: 'GOAL_PROGRESS',
    label: 'Progresso da meta',
    description:
      'Uma meta de vendas cruzou uma faixa de progresso (50%, 80%...).',
    notificationKind: 'CRM_GOAL_PROGRESS',
    severity: 'info',
    urgent: false,
    defaultChannels: { inApp: true, email: false },
    defaultRecipients: ['OWNER', 'EXPLICIT'],
    dedupeWindow: 'once',
    entityId: (p) => p.goalId,
    dedupeSuffix: (p) => `${p.periodKey}:${p.threshold}`,
    template: (p) => ({
      title: p.text?.title ?? `Meta ${p.name}: ${p.threshold}% atingido`,
      body: p.text?.body ?? '',
      path: goalPath(p.goalId),
    }),
  }),
  GOAL_AT_RISK: define({
    id: 'GOAL_AT_RISK',
    label: 'Meta em risco',
    description:
      'Pouco prazo restante e longe do alvo: a meta pode não ser batida.',
    notificationKind: 'CRM_GOAL_AT_RISK',
    severity: 'warning',
    urgent: false,
    defaultChannels: { inApp: true, email: false },
    defaultRecipients: ['OWNER', 'EXPLICIT'],
    dedupeWindow: 'once',
    entityId: (p) => p.goalId,
    dedupeSuffix: (p) => p.periodKey,
    template: (p) => ({
      title: p.text?.title ?? `Meta em risco: ${p.name}`,
      body: p.text?.body ?? 'Pouco prazo restante e longe do alvo.',
      path: goalPath(p.goalId),
    }),
  }),
  CONTRACT_EXPIRING: define({
    id: 'CONTRACT_EXPIRING',
    label: 'Contrato perto de vencer',
    description:
      'Um contrato entrou na janela de renovação ou venceu sem renovar.',
    notificationKind: 'CRM_CONTRACT_EXPIRING',
    severity: 'warning',
    urgent: false,
    defaultChannels: { inApp: true, email: false },
    defaultRecipients: ['OWNER'],
    dedupeWindow: 'once',
    entityId: (p) => p.contractId,
    dedupeSuffix: (p) => `${p.termEnd.toISOString().slice(0, 10)}:${p.window}`,
    template: (p) => ({
      title: `Renovação: ${p.contractName} · ${p.customerName}`,
      body: p.body,
      path: p.path ?? '/crm/customers/renewals',
    }),
  }),
}

export function isCrmNotificationKindId(
  value: string,
): value is CrmNotificationKindId {
  return (CRM_NOTIFICATION_KIND_IDS as readonly string[]).includes(value)
}

export function crmNotificationDefinitions(): CrmNotificationDefinition[] {
  return CRM_NOTIFICATION_KIND_IDS.map(
    (id) => CRM_NOTIFICATION_CATALOG[id] as CrmNotificationDefinition,
  )
}

/** `NotificationKind` values written by the catalog (inbox filter, no digest). */
export function crmNotificationInboxKinds(): string[] {
  return Array.from(
    new Set(crmNotificationDefinitions().map((d) => d.notificationKind)),
  )
}

/** Digest row (`NotificationKind`) that groups the day's overflow. */
export const CRM_DIGEST_NOTIFICATION_KIND = 'CRM_NOTIFICATION_DIGEST'

/**
 * Catalog ids behind a `NotificationKind`, for the legacy emitters that still
 * write the old enum values.
 */
export function catalogKindOfNotificationKind(
  notificationKind: string,
): CrmNotificationKindId | null {
  return (
    CRM_NOTIFICATION_KIND_IDS.find(
      (id) =>
        CRM_NOTIFICATION_CATALOG[id].notificationKind === notificationKind,
    ) ?? null
  )
}

export const CRM_NOTIFICATION_DAILY_CAP_DEFAULT = 50
export const CRM_NOTIFICATION_DAILY_CAP_MAX = 1000
export const CRM_PROPOSAL_PENDING_DAYS_DEFAULT = 3
