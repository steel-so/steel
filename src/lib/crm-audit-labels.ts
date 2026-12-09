import { CRM_LEAD_STAGE_LABELS } from '@/src/lib/crm-funnel'
import { FIELD_LABELS } from '@/src/lib/crm-timeline/diff'

export type CrmAuditEvent =
  | 'created'
  | 'updated'
  | 'deleted'
  | 'activated'
  | 'deactivated'
  | 'sent'
  | 'stage_changed'
  | 'imported'

export type CrmAuditEntity =
  | 'company'
  | 'person'
  | 'opportunity'
  | 'task'
  | 'note'
  | 'lead'
  | 'pipeline'
  | 'custom_field'
  | 'communication_block'
  | 'settings'
  | 'document'
  | 'workflow'

export const CRM_AUDIT_EVENT_TO_ACTION: Record<CrmAuditEvent, string> = {
  created: 'CREATED',
  updated: 'UPDATED',
  deleted: 'DELETED',
  activated: 'ACTIVATED',
  deactivated: 'DEACTIVATED',
  sent: 'SENT',
  stage_changed: 'STAGE_CHANGED',
  imported: 'IMPORTED',
}

export const CRM_AUDIT_ENTITY_LABEL: Record<CrmAuditEntity, string> = {
  company: 'Empresa',
  person: 'Pessoa',
  opportunity: 'Oportunidade',
  task: 'Tarefa',
  note: 'Nota',
  lead: 'Lead',
  pipeline: 'Funil',
  custom_field: 'Campo customizado',
  communication_block: 'Bloqueio',
  settings: 'Configuração',
  document: 'Documento',
  workflow: 'Automação',
}

/** Verbo no passado, usado no resumo da timeline ("criou Lead Ana"). */
export const CRM_AUDIT_EVENT_VERB: Record<CrmAuditEvent, string> = {
  created: 'criou',
  updated: 'atualizou',
  deleted: 'removeu',
  activated: 'ativou',
  deactivated: 'desativou',
  sent: 'enviou',
  stage_changed: 'mudou de etapa',
  imported: 'importou',
}

export const CRM_AUDIT_ACTION_LABEL: Record<string, string> = {
  CREATED: 'Criado',
  UPDATED: 'Atualizado',
  DELETED: 'Excluído',
  ACTIVATED: 'Ativado',
  DEACTIVATED: 'Desativado',
  SENT: 'Enviado',
  STAGE_CHANGED: 'Etapa alterada',
  IMPORTED: 'Importado',
}

export function crmAuditEntityLabel(entity: string): string {
  return CRM_AUDIT_ENTITY_LABEL[entity as CrmAuditEntity] ?? entity
}

export function crmAuditActionLabel(action: string): string {
  return CRM_AUDIT_ACTION_LABEL[action] ?? action
}

const AUDIT_EXTRA_FIELD_LABELS: Record<string, string> = {
  title: 'Título',
  description: 'Descrição',
  kind: 'Tipo',
  theme: 'Tema',
  settings: 'Configurações',
  linkEnabled: 'Link público',
  validUntil: 'Validade',
  leadReopenStage: 'Etapa de reabertura do lead',
  proposalValidityDays: 'Validade da proposta',
  notifyProposalExpiry: 'Aviso de proposta vencida',
  opportunityOwnerStrategy: 'Regras de atribuição do responsável',
  opportunityOwnerPool: 'Rodízio de responsáveis',
  customerInactiveAfterDays: 'Dias para cliente inativo',
  funnelAutomationEnabled: 'Automação do funil',
  funnelAutomationMaxStage: 'Etapa máxima da automação',
  funnelAutomationDisabledEvents: 'Eventos desativados da automação',
  funnelAutomationMaxPerLeadPerDay: 'Limite diário por lead',
  funnelNotifyOwner: 'Avisar o responsável',
  goalNotificationsEnabled: 'Avisos de metas',
  goalAlertThresholds: 'Faixas dos avisos de metas',
  goalNotifyManagers: 'Avisar gestores sobre metas',
  customerWinbackEnabled: 'Reconquista de clientes',
  customerWinbackCampaignId: 'Campanha de reconquista',
  renewalLeadDays: 'Antecedência das renovações',
  renewalAutoCreateOpportunity: 'Criar oportunidade de renovação',
  workflowRunRetentionDays: 'Retenção das execuções',
  reportsMemberVisibility: 'Visibilidade dos relatórios',
  warningEnabled: 'Aviso de previsão de fechamento',
  lateStageProbability: 'Probabilidade de etapa avançada',
  crmNotificationDailyCapPerUser: 'Limite diário de avisos',
  crmNotificationQuietStart: 'Início do horário silencioso',
  crmNotificationQuietEnd: 'Fim do horário silencioso',
  disabledNotificationKinds: 'Avisos desativados',
  mandatoryNotificationKinds: 'Avisos obrigatórios',
}

export function crmAuditFieldLabel(field: string): string {
  return AUDIT_EXTRA_FIELD_LABELS[field] ?? FIELD_LABELS[field] ?? field
}

const AUDIT_VALUE_LABELS: Record<string, string> = {
  ...CRM_LEAD_STAGE_LABELS,
  ARCHIVED: 'Arquivado',
  DRAFT: 'Rascunho',
  SENT: 'Enviado',
  VIEWED: 'Visualizado',
  ACCEPTED: 'Aceito',
  EXPIRED: 'Expirado',
}

function auditChangeToken(token: string): string {
  const [from, to] = token.split(' → ')
  if (to === undefined) return crmAuditFieldLabel(token)
  return `${AUDIT_VALUE_LABELS[from] ?? from} → ${AUDIT_VALUE_LABELS[to] ?? to}`
}

/**
 * Traduz o trecho final "(campo, campo)" ou "(ETAPA → ETAPA)" do resumo para
 * pt-BR. Vale também para linhas antigas, gravadas com os códigos crus.
 */
export function crmAuditSummaryLabel(summary: string): string {
  const match = /^(.*) \(([^()]+)\)$/.exec(summary)
  if (!match) return summary
  const tokens = match[2].split(', ').map(auditChangeToken)
  return `${match[1]} (${tokens.join(', ')})`
}
