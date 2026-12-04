import { auditMutation } from '@/lib/axiom/audit'
import { ok, type Result } from '@/src/lib/result'
import {
  toCrmMailingListDTO,
  toCrmMailingListMemberDTO,
} from '@/src/mappers/crm-email-marketing.mapper'
import { CrmEmailOptOutRepository } from '@/src/repositories/crm-email-opt-out.repository'
import {
  CrmMailingListMemberRepository,
  CrmMailingListRepository,
} from '@/src/repositories/crm-mailing-list.repository'
import type {
  AddCrmMailingListMemberDTO,
  CreateCrmMailingListDTO,
  UpdateCrmMailingListDTO,
} from '@/src/schemas/crm-mailing-list.schema'
import type {
  CrmMailingListDTO,
  CrmMailingListMemberDTO,
} from '@/types/crm-email-marketing'
import { assertModuleMember } from './authz'
import { CrmLeadService } from './crm-lead.service'

export const DISQUALIFIED_LOST_REASON = 'Desqualificado'

export const CrmMailingListService = {
  async list(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<CrmMailingListDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'email',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const result = await CrmMailingListRepository.listByWorkspace(workspaceId)
    if (!result.ok) return result

    return ok(result.value.map(toCrmMailingListDTO))
  },

  async create(
    actorId: string,
    workspaceId: string,
    dto: CreateCrmMailingListDTO,
  ): Promise<Result<CrmMailingListDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'email',
      action: 'CREATE',
    })
    if (!membership.ok) return membership

    const result = await CrmMailingListRepository.create({
      workspaceId,
      createdById: actorId,
      name: dto.name,
      description: dto.description,
    })

    if (!result.ok) {
      auditMutation({
        entity: 'crm_mailing_list',
        action: 'create',
        actorId,
        outcome: 'failure',
        reason: result.error.code,
      })
      return result
    }

    auditMutation({
      entity: 'crm_mailing_list',
      action: 'create',
      actorId,
      targetId: result.value.id,
    })

    return ok(toCrmMailingListDTO(result.value))
  },

  async update(
    actorId: string,
    workspaceId: string,
    listId: string,
    dto: UpdateCrmMailingListDTO,
  ): Promise<Result<CrmMailingListDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'email',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const existing = await CrmMailingListRepository.findById(
      listId,
      workspaceId,
    )
    if (!existing.ok) return existing

    const result = await CrmMailingListRepository.update(listId, {
      name: dto.name,
      description: dto.description,
    })
    if (!result.ok) return result

    auditMutation({
      entity: 'crm_mailing_list',
      action: 'update',
      actorId,
      targetId: listId,
      meta: { fields: Object.keys(dto) },
    })

    return ok(toCrmMailingListDTO(result.value))
  },

  async remove(
    actorId: string,
    workspaceId: string,
    listId: string,
  ): Promise<Result<void>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'email',
      action: 'DELETE',
    })
    if (!membership.ok) return membership

    const existing = await CrmMailingListRepository.findById(
      listId,
      workspaceId,
    )
    if (!existing.ok) return existing

    const result = await CrmMailingListRepository.softDelete(listId)
    if (!result.ok) return result

    auditMutation({
      entity: 'crm_mailing_list',
      action: 'delete',
      actorId,
      targetId: listId,
    })

    return ok(undefined)
  },

  async listMembers(
    actorId: string,
    workspaceId: string,
    listId: string,
  ): Promise<Result<CrmMailingListMemberDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'email',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const list = await CrmMailingListRepository.findById(listId, workspaceId)
    if (!list.ok) return list

    const result = await CrmMailingListMemberRepository.listByList(listId)
    if (!result.ok) return result

    const stats = await CrmMailingListMemberRepository.campaignStats(
      workspaceId,
      result.value,
    )
    if (!stats.ok) return stats

    return ok(
      result.value.map((member) => {
        const byEmail = member.email
          ? stats.value.byEmail.get(member.email.trim().toLowerCase())
          : undefined
        const byPerson = member.personId
          ? stats.value.byPerson.get(member.personId)
          : undefined
        // The same campaign can match by both keys; the larger counter is
        // the superset for one contact, so it avoids double counting.
        return toCrmMailingListMemberDTO(member, {
          campaignsSent: Math.max(byEmail?.sent ?? 0, byPerson?.sent ?? 0),
          campaignsRead: Math.max(byEmail?.read ?? 0, byPerson?.read ?? 0),
        })
      }),
    )
  },

  async addMember(
    actorId: string,
    workspaceId: string,
    listId: string,
    dto: AddCrmMailingListMemberDTO,
  ): Promise<Result<CrmMailingListMemberDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'email',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const list = await CrmMailingListRepository.findById(listId, workspaceId)
    if (!list.ok) return list

    const result = await CrmMailingListMemberRepository.add({
      mailingListId: listId,
      email: dto.email,
      phone: dto.phone,
      name: dto.name,
      personId: dto.personId,
    })
    if (!result.ok) return result

    auditMutation({
      entity: 'crm_mailing_list',
      action: 'update',
      actorId,
      targetId: listId,
      meta: { memberAdded: dto.email ?? dto.phone },
    })

    return ok(toCrmMailingListMemberDTO(result.value))
  },

  async removeMember(
    actorId: string,
    workspaceId: string,
    listId: string,
    memberId: string,
  ): Promise<Result<void>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'email',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const list = await CrmMailingListRepository.findById(listId, workspaceId)
    if (!list.ok) return list

    const member = await CrmMailingListMemberRepository.findById(
      memberId,
      listId,
    )
    if (!member.ok) return member

    const contacts = await CrmMailingListMemberRepository.findContactsByEmail(
      workspaceId,
      member.value.email,
      member.value.personId,
    )
    if (!contacts.ok) return contacts

    // Flag the address first: it keeps the contact out of every future
    // campaign, so a failure must not leave a half-removed member.
    if (member.value.email) {
      const optOut = await CrmEmailOptOutRepository.upsert({
        workspaceId,
        email: member.value.email,
        personId: member.value.personId ?? contacts.value.personIds[0] ?? null,
        source: 'DISQUALIFIED',
      })
      if (!optOut.ok) return optOut
    }

    // Close open leads through the regular service so stage side effects,
    // notifications, webhooks and audit run. A lead the actor cannot close
    // (permissions, proposal gate) is counted, not fatal.
    let leadsClosed = 0
    for (const leadId of contacts.value.leadIds) {
      const closed = await CrmLeadService.closeLost(
        actorId,
        workspaceId,
        leadId,
        {
          lostReason: DISQUALIFIED_LOST_REASON,
          lostNote: `Removido da lista "${list.value.name}" e marcado como desqualificado.`,
        },
      )
      if (closed.ok) leadsClosed += 1
    }

    const result = await CrmMailingListMemberRepository.remove(memberId)
    if (!result.ok) return result

    auditMutation({
      entity: 'crm_mailing_list',
      action: 'update',
      actorId,
      targetId: listId,
      meta: {
        memberRemoved: memberId,
        disqualified: true,
        email: member.value.email,
        personIds: contacts.value.personIds,
        leadsFound: contacts.value.leadIds.length,
        leadsClosed,
      },
    })

    return ok(undefined)
  },
}
