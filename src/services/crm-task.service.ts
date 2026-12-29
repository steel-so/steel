import { auditMutation } from '@/lib/axiom/audit'
import { validationError } from '@/src/errors'
import { isDemoMeetingTitle } from '@/src/lib/crm-commercial-intent'
import { err, ok, type Result } from '@/src/lib/result'
import { indexSearchDocument } from '@/src/lib/search/index-hooks'
import { toCrmTaskDTO } from '@/src/mappers/crm-task.mapper'
import { CrmTaskRepository } from '@/src/repositories/crm-task.repository'
import type {
  CreateCrmTaskDTO,
  ListCrmTasksDTO,
  UpdateCrmTaskDTO,
} from '@/src/schemas/crm-task.schema'
import type { CrmTaskDTO } from '@/types/crm-task'
import { assertModuleMember } from './authz'
import { recordCrmActivity } from './crm-activity-recorder'
import { CrmLeadFunnelTrigger } from './crm-lead-funnel-trigger'
import { assertLinkedRecords } from './crm-linked-records'
import { notifyCrmTaskAssigned } from './crm-notifications'
import { dispatchCrmWorkflowRecordEvent } from './crm-workflow-dispatcher'

type FollowUpShape = {
  kind?: string | null
  dueDate?: Date | null
  leadId?: string | null
  opportunityId?: string | null
  personId?: string | null
  companyId?: string | null
}

/** A follow-up is a dated reminder about someone: it needs both. */
function validateFollowUp(task: FollowUpShape) {
  if (task.kind !== 'FOLLOW_UP') return null
  if (!task.dueDate) {
    return validationError('Um follow-up precisa de data e hora')
  }
  if (
    !task.leadId &&
    !task.opportunityId &&
    !task.personId &&
    !task.companyId
  ) {
    return validationError(
      'Vincule o follow-up a um lead, oportunidade, pessoa ou empresa',
    )
  }
  return null
}

export const CrmTaskService = {
  async list(
    actorId: string,
    workspaceId: string,
    filters: ListCrmTasksDTO,
  ): Promise<Result<CrmTaskDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'tasks',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const result = await CrmTaskRepository.listByWorkspace(workspaceId, filters)
    if (!result.ok) return result

    return ok(result.value.map(toCrmTaskDTO))
  },

  async create(
    actorId: string,
    workspaceId: string,
    dto: CreateCrmTaskDTO,
  ): Promise<Result<CrmTaskDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'tasks',
      action: 'CREATE',
    })
    if (!membership.ok) return membership

    const invalid = validateFollowUp(dto)
    if (invalid) return err(invalid)

    const links = await assertLinkedRecords(workspaceId, {
      ...dto,
      memberId: dto.assigneeId,
    })
    if (!links.ok) return links

    const result = await CrmTaskRepository.create({
      workspaceId,
      createdById: actorId,
      title: dto.title,
      status: dto.status,
      body: dto.body,
      dueDate: dto.dueDate,
      // A follow-up with no assignee would never reach the reminder tick.
      assigneeId:
        dto.assigneeId ?? (dto.kind === 'FOLLOW_UP' ? actorId : undefined),
      companyId: dto.companyId,
      personId: dto.personId,
      opportunityId: dto.opportunityId,
      leadId: dto.leadId,
      kind: dto.kind,
    })

    if (!result.ok) {
      auditMutation({
        entity: 'crm_task',
        action: 'create',
        actorId,
        outcome: 'failure',
        reason: result.error.code,
      })
      return result
    }

    auditMutation({
      entity: 'crm_task',
      action: 'create',
      actorId,
      targetId: result.value.id,
    })

    const createdDto = toCrmTaskDTO(result.value)
    void recordCrmActivity({
      workspaceId,
      actorUserId: actorId,
      entity: 'task',
      event: 'created',
      record: createdDto,
    })

    void dispatchCrmWorkflowRecordEvent({
      workspaceId,
      actorUserId: actorId,
      entity: 'task',
      event: 'created',
      record: createdDto,
    })

    void notifyCrmTaskAssigned({
      workspaceId,
      task: result.value,
      assigneeId: result.value.assigneeId,
      actorId,
    })

    if (isDemoMeetingTitle(result.value.title)) {
      void CrmLeadFunnelTrigger.fire(
        {
          workspaceId,
          opportunityId: result.value.opportunityId,
          personId: result.value.personId,
          companyId: result.value.companyId,
        },
        result.value.status === 'DONE' ? 'DEMO_DONE' : 'DEMO_SCHEDULED',
        'task',
        result.value.id,
      )
    }

    void indexSearchDocument('crm-task', workspaceId, createdDto.id)
    return ok(createdDto)
  },

  async update(
    actorId: string,
    workspaceId: string,
    taskId: string,
    dto: UpdateCrmTaskDTO,
  ): Promise<Result<CrmTaskDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'tasks',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const existing = await CrmTaskRepository.findById(taskId, workspaceId)
    if (!existing.ok) return existing

    const invalid = validateFollowUp({
      kind: dto.kind ?? existing.value.kind,
      dueDate: dto.dueDate === undefined ? existing.value.dueDate : dto.dueDate,
      leadId: dto.leadId === undefined ? existing.value.leadId : dto.leadId,
      opportunityId:
        dto.opportunityId === undefined
          ? existing.value.opportunityId
          : dto.opportunityId,
      personId:
        dto.personId === undefined ? existing.value.personId : dto.personId,
      companyId:
        dto.companyId === undefined ? existing.value.companyId : dto.companyId,
    })
    if (invalid) return err(invalid)

    const links = await assertLinkedRecords(
      workspaceId,
      { ...dto, memberId: dto.assigneeId },
      { ...existing.value, memberId: existing.value.assigneeId },
    )
    if (!links.ok) return links

    const result = await CrmTaskRepository.update(taskId, {
      title: dto.title,
      status: dto.status,
      body: dto.body,
      dueDate: dto.dueDate,
      assigneeId: dto.assigneeId,
      companyId: dto.companyId,
      personId: dto.personId,
      opportunityId: dto.opportunityId,
      leadId: dto.leadId,
      kind: dto.kind,
      updatedById: actorId,
    })
    if (!result.ok) return result

    auditMutation({
      entity: 'crm_task',
      action: 'update',
      actorId,
      targetId: taskId,
      meta: { fields: Object.keys(dto) },
    })

    const updatedDto = toCrmTaskDTO(result.value)
    void recordCrmActivity({
      workspaceId,
      actorUserId: actorId,
      entity: 'task',
      event: 'updated',
      record: updatedDto,
    })

    void dispatchCrmWorkflowRecordEvent({
      workspaceId,
      actorUserId: actorId,
      entity: 'task',
      event: 'updated',
      record: updatedDto,
    })

    if (
      result.value.assigneeId &&
      result.value.assigneeId !== existing.value.assigneeId
    ) {
      void notifyCrmTaskAssigned({
        workspaceId,
        task: result.value,
        assigneeId: result.value.assigneeId,
        actorId,
      })
    }

    if (
      result.value.status === 'DONE' &&
      existing.value.status !== 'DONE' &&
      isDemoMeetingTitle(result.value.title)
    ) {
      void CrmLeadFunnelTrigger.fire(
        {
          workspaceId,
          opportunityId: result.value.opportunityId,
          personId: result.value.personId,
          companyId: result.value.companyId,
        },
        'DEMO_DONE',
        'task',
        taskId,
      )
    }

    void indexSearchDocument('crm-task', workspaceId, taskId)
    return ok(updatedDto)
  },

  async remove(
    actorId: string,
    workspaceId: string,
    taskId: string,
  ): Promise<Result<void>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'tasks',
      action: 'DELETE',
    })
    if (!membership.ok) return membership

    const existing = await CrmTaskRepository.findById(taskId, workspaceId)
    if (!existing.ok) return existing

    const result = await CrmTaskRepository.softDelete(taskId)
    if (!result.ok) return result

    auditMutation({
      entity: 'crm_task',
      action: 'delete',
      actorId,
      targetId: taskId,
    })

    void recordCrmActivity({
      workspaceId,
      actorUserId: actorId,
      entity: 'task',
      event: 'deleted',
      record: toCrmTaskDTO(existing.value),
    })

    void dispatchCrmWorkflowRecordEvent({
      workspaceId,
      actorUserId: actorId,
      entity: 'task',
      event: 'deleted',
      record: toCrmTaskDTO(existing.value),
    })

    void indexSearchDocument('crm-task', workspaceId, taskId)
    return ok(undefined)
  },

  async reorder(
    actorId: string,
    workspaceId: string,
    orderedIds: string[],
  ): Promise<Result<void>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'tasks',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    return CrmTaskRepository.reorder(workspaceId, orderedIds)
  },
}
