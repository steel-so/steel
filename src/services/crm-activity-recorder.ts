import {
  CRM_AUDIT_ENTITY_LABEL,
  CRM_AUDIT_EVENT_TO_ACTION,
  CRM_AUDIT_EVENT_VERB,
  type CrmAuditEntity as Entity,
  type CrmAuditEvent as Event,
} from '@/src/lib/crm-audit-labels'
import { runAsSystem } from '@/src/lib/db-scope'
import { CrmActivityRepository } from '@/src/repositories/crm-activity.repository'

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/**
 * Resolve os vínculos de timeline (company/person/opportunity) a partir do
 * DTO. Para a própria entidade, o `id` é o vínculo (ex.: company →
 * companyId = id). Para entidades-filho usa os FKs do registro.
 */
function resolveLinks(
  entity: Entity,
  record: Record<string, unknown>,
): { companyId?: string; personId?: string; opportunityId?: string } {
  const id = str(record.id)
  return {
    companyId: entity === 'company' ? id : str(record.companyId),
    personId:
      entity === 'person'
        ? id
        : (str(record.personId) ?? str(record.pointOfContactId)),
    opportunityId: entity === 'opportunity' ? id : str(record.opportunityId),
  }
}

/** Texto curto para a timeline (ex.: "atualizou Empresa Acme"). */
function buildSummary(
  entity: Entity,
  event: Event,
  record: Record<string, unknown>,
  fields?: string[],
): string {
  const name = str(record.name) ?? str(record.title) ?? ''
  const base = `${CRM_AUDIT_EVENT_VERB[event]} ${CRM_AUDIT_ENTITY_LABEL[entity]}`
  const subject = name ? `${base} ${name}` : base
  return fields?.length ? `${subject} (${fields.join(', ')})` : subject
}

/**
 * Registra uma atividade de CRUD na timeline. Chamado pelos services de
 * Empresas/Pessoas/Oportunidades/Tarefas/Notas, Leads, Funis, Campos,
 * Bloqueios, Configurações, Documentos e Automações. `fields` lista só os
 * nomes dos campos alterados, nunca valores.
 * **Nunca lança** — falha de auditoria não pode derrubar a operação
 * principal; `CrmActivityRepository.record` já engole erros de banco e
 * retorna `Result`, então basta ignorar o resultado.
 */
export function recordCrmActivity(...args: Parameters<typeof saveActivity>) {
  return runAsSystem(() => saveActivity(...args))
}

async function saveActivity(params: {
  workspaceId: string
  actorUserId: string
  entity: Entity
  event: Event
  record: object
  fields?: string[]
}): Promise<void> {
  const record = params.record as Record<string, unknown>
  const entityId = str(record.id)
  if (!entityId) return

  const links = resolveLinks(params.entity, record)

  await CrmActivityRepository.record({
    workspaceId: params.workspaceId,
    actorUserId: params.actorUserId,
    action: CRM_AUDIT_EVENT_TO_ACTION[params.event],
    entity: params.entity,
    entityId,
    companyId: links.companyId,
    personId: links.personId,
    opportunityId: links.opportunityId,
    summary: buildSummary(params.entity, params.event, record, params.fields),
  })
}
