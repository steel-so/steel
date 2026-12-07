import type { Prisma } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { forbidden } from '@/src/errors/app-error'
import { err, ok, type Result } from '@/src/lib/result'
import { toCrmStickyNoteDTO } from '@/src/mappers/crm-sticky-note.mapper'
import { CrmStickyNoteRepository } from '@/src/repositories/crm-sticky-note.repository'
import type {
  CreateCrmStickyNoteDTO,
  UpdateCrmStickyNoteDTO,
} from '@/src/schemas/crm-sticky-note.schema'
import type { CrmStickyNoteDTO } from '@/types/crm-sticky-note'
import { assertModuleMember } from './authz'

/**
 * Sticky notes of the CRM are shared by the whole workspace: every member
 * with CRM access reads, creates and edits them. Deleting is limited to the
 * author and to the workspace's privileged roles (checked below, so the
 * notes permission matrix only needs to grant viewing).
 */
export const CrmStickyNoteService = {
  async list(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<CrmStickyNoteDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'notes',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const result = await CrmStickyNoteRepository.listByWorkspace(workspaceId)
    if (!result.ok) return result

    return ok(result.value.map(toCrmStickyNoteDTO))
  },

  async create(
    actorId: string,
    workspaceId: string,
    dto: CreateCrmStickyNoteDTO,
  ): Promise<Result<CrmStickyNoteDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'notes',
      action: 'CREATE',
    })
    if (!membership.ok) return membership

    const result = await CrmStickyNoteRepository.create({
      workspaceId,
      createdById: actorId,
      content: dto.content as Prisma.InputJsonValue | undefined,
      color: dto.color,
    })
    if (!result.ok) {
      auditMutation({
        entity: 'crm_sticky_note',
        action: 'create',
        actorId,
        outcome: 'failure',
        reason: result.error.code,
      })
      return result
    }

    auditMutation({
      entity: 'crm_sticky_note',
      action: 'create',
      actorId,
      targetId: result.value.id,
    })
    return ok(toCrmStickyNoteDTO(result.value))
  },

  async update(
    actorId: string,
    workspaceId: string,
    stickyNoteId: string,
    dto: UpdateCrmStickyNoteDTO,
  ): Promise<Result<CrmStickyNoteDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'notes',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const existing = await CrmStickyNoteRepository.findById(
      stickyNoteId,
      workspaceId,
    )
    if (!existing.ok) return existing

    const result = await CrmStickyNoteRepository.update(stickyNoteId, {
      content: dto.content as Prisma.InputJsonValue | undefined,
      color: dto.color,
    })
    if (!result.ok) {
      auditMutation({
        entity: 'crm_sticky_note',
        action: 'update',
        actorId,
        targetId: stickyNoteId,
        outcome: 'failure',
        reason: result.error.code,
        meta: { fields: Object.keys(dto) },
      })
      return result
    }

    auditMutation({
      entity: 'crm_sticky_note',
      action: 'update',
      actorId,
      targetId: stickyNoteId,
      meta: { fields: Object.keys(dto) },
    })
    return ok(toCrmStickyNoteDTO(result.value))
  },

  async delete(
    actorId: string,
    workspaceId: string,
    stickyNoteId: string,
  ): Promise<Result<void>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'notes',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const existing = await CrmStickyNoteRepository.findById(
      stickyNoteId,
      workspaceId,
    )
    if (!existing.ok) return existing

    const isAuthor = existing.value.createdById === actorId
    const isPrivileged = membership.value.isPrivileged
    if (!isAuthor && !isPrivileged) {
      auditMutation({
        entity: 'crm_sticky_note',
        action: 'delete',
        actorId,
        targetId: stickyNoteId,
        outcome: 'failure',
        reason: 'not_author',
      })
      return err(forbidden())
    }

    const result = await CrmStickyNoteRepository.delete(stickyNoteId)
    if (!result.ok) {
      auditMutation({
        entity: 'crm_sticky_note',
        action: 'delete',
        actorId,
        targetId: stickyNoteId,
        outcome: 'failure',
        reason: result.error.code,
      })
      return result
    }

    auditMutation({
      entity: 'crm_sticky_note',
      action: 'delete',
      actorId,
      targetId: stickyNoteId,
    })
    return ok(undefined)
  },
}
