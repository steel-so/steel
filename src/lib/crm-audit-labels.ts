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
