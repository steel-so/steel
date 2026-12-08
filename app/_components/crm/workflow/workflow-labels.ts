import { SYSTEM_TRIGGER_LABELS } from '@/src/lib/crm-workflow/triggers'
import type {
  CrmWorkflowDelayUnit,
  CrmWorkflowDueUnit,
  CrmWorkflowEntity,
  CrmWorkflowFilterOperator,
  CrmWorkflowFormFieldType,
  CrmWorkflowNodeType,
  CrmWorkflowNotifyAudience,
  CrmWorkflowRunStatus,
  CrmWorkflowRunStepStatus,
  CrmWorkflowScoreMode,
  CrmWorkflowStage,
  CrmWorkflowStatus,
  CrmWorkflowTaskKind,
  CrmWorkflowTemperature,
  CrmWorkflowTriggerType,
} from '@/src/schemas/crm-workflow.schema'

/**
 * pt-BR labels for every enum the workflow editor and the runs drawer show.
 * The wire values stay in English (they are the API contract); only what the
 * user reads is translated here, in one place.
 */

export const WORKFLOW_TRIGGER_LABELS: Record<CrmWorkflowTriggerType, string> = {
  'record-is-created': 'Registro criado',
  'record-is-updated': 'Registro atualizado',
  'record-is-deleted': 'Registro excluído',
  'record-is-created-or-updated': 'Registro criado/atualizado',
  'launch-manually': 'Disparo manual',
  'on-a-schedule': 'Agendado',
  webhook: 'Chamada de outro sistema (webhook)',
  'newsletter-subscribed': 'Assinou newsletter',
  'newsletter-unsubscribed': 'Saiu da newsletter',
  'newsletter-link-clicked': 'Clicou em link da newsletter',
  'newsletter-issue-opened': 'Abriu edição da newsletter',
  ...SYSTEM_TRIGGER_LABELS,
}

export const WORKFLOW_NODE_LABELS: Record<CrmWorkflowNodeType, string> = {
  'create-record': 'Criar registro',
  'update-record': 'Atualizar registro',
  'delete-record': 'Excluir registro',
  'search-records': 'Buscar registros',
  'create-or-update-record': 'Criar ou atualizar registro',
  iterator: 'Repetir para cada item',
  filter: 'Filtro',
  'if-else': 'Se / senão',
  delay: 'Aguardar período',
  'end-automation': 'Encerrar a automação',
  'add-to-list': 'Adicionar à lista',
  'remove-from-list': 'Remover da lista',
  'change-score': 'Alterar pontuação',
  'change-classification': 'Alterar classificação',
  'change-stage': 'Alterar etapa comercial',
  'start-ai-attendance': 'Iniciar atendimento por IA',
  'handoff-to-human': 'Encaminhar para atendimento humano',
  'create-opportunity': 'Criar oportunidade comercial',
  'create-task': 'Criar tarefa',
  notify: 'Notificar',
  'send-email': 'Enviar e-mail',
  'draft-email': 'Rascunho de e-mail',
  form: 'Formulário',
  'send-whatsapp-template': 'Enviar WhatsApp',
  'create-ticket': 'Criar chamado',
}

export const TICKET_TYPE_LABELS = {
  INCIDENT: 'Incidente',
  SERVICE_REQUEST: 'Requisição',
  CHANGE: 'Mudança',
  PROBLEM: 'Problema',
} as const

export const WORKFLOW_ENTITY_LABELS: Record<CrmWorkflowEntity, string> = {
  company: 'Empresa',
  person: 'Pessoa',
  opportunity: 'Oportunidade',
  task: 'Tarefa',
  note: 'Nota',
}

export const WORKFLOW_DELAY_UNIT_LABELS: Record<CrmWorkflowDelayUnit, string> =
  {
    seconds: 'Segundos',
    minutes: 'Minutos',
    hours: 'Horas',
    days: 'Dias',
  }

export const WORKFLOW_OPERATOR_LABELS: Record<
  CrmWorkflowFilterOperator,
  string
> = {
  equals: 'é igual a',
  not_equals: 'é diferente de',
  contains: 'contém',
  not_contains: 'não contém',
  is_empty: 'está vazio',
  is_not_empty: 'não está vazio',
  gt: 'maior que',
  gte: 'maior ou igual a',
  lt: 'menor que',
  lte: 'menor ou igual a',
}

export const WORKFLOW_FORM_FIELD_TYPE_LABELS: Record<
  CrmWorkflowFormFieldType,
  string
> = {
  text: 'Texto',
  long_text: 'Texto longo',
  number: 'Número',
  boolean: 'Sim/não',
  select: 'Seleção',
  date: 'Data',
}

export const WORKFLOW_RUN_STATUS_LABELS: Record<CrmWorkflowRunStatus, string> =
  {
    PENDING: 'Na fila',
    RUNNING: 'Em execução',
    WAITING: 'Aguardando',
    COMPLETED: 'Concluída',
    FAILED: 'Falhou',
    CANCELED: 'Cancelada',
    SKIPPED: 'Sem efeito',
  }

export const WORKFLOW_STATUS_LABELS: Record<CrmWorkflowStatus, string> = {
  DRAFT: 'Rascunho',
  ACTIVE: 'Ativa',
  PAUSED: 'Pausada',
  CANCELED: 'Cancelada',
}

export const WORKFLOW_SCORE_MODE_LABELS: Record<CrmWorkflowScoreMode, string> =
  {
    add: 'Somar pontos',
    subtract: 'Subtrair pontos',
    set: 'Definir a pontuação',
  }

export const WORKFLOW_TEMPERATURE_LABELS: Record<
  CrmWorkflowTemperature,
  string
> = {
  COLD: 'Frio',
  WARM: 'Morno',
  HOT: 'Quente',
  QUALIFIED: 'Qualificado',
}

export const WORKFLOW_STAGE_LABELS: Record<CrmWorkflowStage, string> = {
  RECEIVED: 'Recebido',
  QUALIFIED: 'Qualificado',
  IN_SERVICE: 'Em atendimento',
  DEMO_SCHEDULED: 'Demonstração agendada',
  DEMO_DONE: 'Demonstração feita',
  PROPOSAL_SENT: 'Proposta enviada',
  NEGOTIATION: 'Negociação',
  AWAITING_APPROVAL: 'Aguardando aprovação',
  WON: 'Ganho',
  LOST: 'Perdido',
}

export const WORKFLOW_TASK_KIND_LABELS: Record<CrmWorkflowTaskKind, string> = {
  TASK: 'Tarefa',
  FOLLOW_UP: 'Follow-up',
  MEETING: 'Reunião',
}

export const WORKFLOW_DUE_UNIT_LABELS: Record<CrmWorkflowDueUnit, string> = {
  minutes: 'Minutos',
  hours: 'Horas',
  days: 'Dias',
}

export const WORKFLOW_NOTIFY_AUDIENCE_LABELS: Record<
  CrmWorkflowNotifyAudience,
  string
> = {
  USER: 'Uma pessoa',
  OWNER: 'Responsável pelo lead',
  TEAM: 'Uma equipe',
}

/** Reasons a step was skipped on purpose, as the run log shows them. */
export const WORKFLOW_SKIP_REASON_LABELS: Record<string, string> = {
  blocked: 'Contato na lista de bloqueio',
  opted_out: 'Contato pediu para não receber',
  'no-lead': 'Nenhum lead encontrado',
  'no-contact': 'Contato sem e-mail ou telefone',
  'no-conversation': 'Sem conversa de WhatsApp',
  'no-recipient': 'Sem destinatário',
  'not-forward': 'O lead já está nesta etapa ou além',
  'lead-closed': 'O lead já foi fechado',
  'beyond-max-stage': 'Além da etapa máxima permitida',
  'requires-confirmation': 'Etapas de fechamento exigem confirmação manual',
  'automation-disabled': 'Automação do funil desligada',
  'daily-limit': 'Limite diário do lead atingido',
  'already-applied': 'Já aplicada nesta execução',
  'list-not-found': 'Lista não encontrada',
}

export function workflowSkipReason(reason: unknown): string {
  return typeof reason === 'string'
    ? (WORKFLOW_SKIP_REASON_LABELS[reason] ?? reason)
    : ''
}

export const WORKFLOW_STEP_STATUS_LABELS: Record<
  CrmWorkflowRunStepStatus,
  string
> = {
  PENDING: 'Pendente',
  RUNNING: 'Em execução',
  COMPLETED: 'Concluída',
  FAILED: 'Falhou',
  SKIPPED: 'Ignorada',
}

/** Label for a node type that may come from an older definition. */
export function workflowNodeLabel(type: string): string {
  return WORKFLOW_NODE_LABELS[type as CrmWorkflowNodeType] ?? type
}

/** Label for a trigger type as the runs API returns it. */
export function workflowTriggerLabel(type: string): string {
  return WORKFLOW_TRIGGER_LABELS[type as CrmWorkflowTriggerType] ?? type
}

/** Public trigger address of a webhook workflow (`app/api/crm/workflows/[webhookToken]/trigger`). */
export function webhookTriggerPath(token: string): string {
  return `/api/crm/workflows/${token}/trigger`
}
