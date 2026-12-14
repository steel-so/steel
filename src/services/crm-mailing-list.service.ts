import { auditMutation } from '@/lib/axiom/audit'
import { badRequest } from '@/src/errors'
import {
  type MailingListCsvExportRow,
  mailingListMembersToCsv,
} from '@/src/lib/crm-mailing-list-csv'
import { err, ok, type Result } from '@/src/lib/result'
import {
  toCrmMailingListDTO,
  toCrmMailingListMemberDTO,
} from '@/src/mappers/crm-email-marketing.mapper'
import { CrmEmailOptOutRepository } from '@/src/repositories/crm-email-opt-out.repository'
import {
  CrmMailingListMemberRepository,
  CrmMailingListRepository,
  type LeadSnapshot,
} from '@/src/repositories/crm-mailing-list.repository'
import type {
  AddCrmMailingListMemberDTO,
  CreateCrmMailingListDTO,
  DuplicateCrmMailingListDTO,
  ImportCrmMailingListMembersDTO,
  ListCrmMailingListMembersQuery,
  ListCrmMailingListsQuery,
  UpdateCrmMailingListDTO,
  UpdateCrmMailingListMemberDTO,
} from '@/src/schemas/crm-mailing-list.schema'
import type {
  CrmMailingListDTO,
  CrmMailingListFacetsDTO,
  CrmMailingListMemberDTO,
} from '@/types/crm-email-marketing'
import { assertModuleMember } from './authz'
import { CrmLeadService } from './crm-lead.service'

const EMAIL_PATTERN = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/

async function loadLeadSnapshot(workspaceId: string, leadId?: string) {
  if (!leadId) return ok(undefined)
  const snapshots = await CrmMailingListMemberRepository.findLeadSnapshots(
    workspaceId,
    [leadId],
  )
  if (!snapshots.ok) return snapshots
  return ok(snapshots.value[0])
}

export const CrmMailingListService = {
  async list(
    actorId: string,
    workspaceId: string,
    query: Partial<ListCrmMailingListsQuery> = {},
  ): Promise<Result<CrmMailingListDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'email',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const result = await CrmMailingListRepository.listByWorkspace(
      workspaceId,
      query,
    )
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
      rating: dto.rating,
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
      rating: dto.rating,
      archivedAt:
        dto.archived === undefined
          ? undefined
          : dto.archived
            ? new Date()
            : null,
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

  async duplicate(
    actorId: string,
    workspaceId: string,
    listId: string,
    dto: DuplicateCrmMailingListDTO,
  ): Promise<Result<CrmMailingListDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'email',
      action: 'CREATE',
    })
    if (!membership.ok) return membership

    const source = await CrmMailingListRepository.findById(listId, workspaceId)
    if (!source.ok) return source

    const result = await CrmMailingListRepository.duplicate(source.value, {
      name: dto.name ?? `${source.value.name} (cópia)`,
      createdById: actorId,
      includeMembers: dto.includeMembers,
    })
    if (!result.ok) return result

    auditMutation({
      entity: 'crm_mailing_list',
      action: 'create',
      actorId,
      targetId: result.value.id,
      meta: { duplicatedFrom: listId, includeMembers: dto.includeMembers },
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
    filter: ListCrmMailingListMembersQuery = {},
  ): Promise<Result<CrmMailingListMemberDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'email',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const list = await CrmMailingListRepository.findById(listId, workspaceId)
    if (!list.ok) return list

    const result = await CrmMailingListMemberRepository.listByList(
      listId,
      filter,
    )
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

    const snapshot = await loadLeadSnapshot(workspaceId, dto.leadId)
    if (!snapshot.ok) return snapshot

    const result = await CrmMailingListMemberRepository.add({
      mailingListId: listId,
      email: dto.email,
      phone: dto.phone,
      name: dto.name ?? snapshot.value?.name,
      personId: dto.personId,
      leadId: dto.leadId,
      status: dto.status,
      company: dto.company ?? snapshot.value?.company,
      city: dto.city ?? snapshot.value?.city,
      state: dto.state ?? snapshot.value?.state,
      origin: dto.origin ?? snapshot.value?.origin,
      temperature: dto.temperature ?? snapshot.value?.temperature,
      leadStage: dto.leadStage ?? snapshot.value?.leadStage,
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

  async updateMember(
    actorId: string,
    workspaceId: string,
    listId: string,
    memberId: string,
    dto: UpdateCrmMailingListMemberDTO,
  ): Promise<Result<CrmMailingListMemberDTO>> {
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

    const result = await CrmMailingListMemberRepository.update(memberId, dto)
    if (!result.ok) return result

    auditMutation({
      entity: 'crm_mailing_list',
      action: 'update',
      actorId,
      targetId: listId,
      meta: { memberUpdated: memberId, fields: Object.keys(dto) },
    })

    return ok(toCrmMailingListMemberDTO(result.value))
  },

  async importMembers(
    actorId: string,
    workspaceId: string,
    listId: string,
    dto: ImportCrmMailingListMembersDTO,
  ): Promise<Result<{ added: number; skipped: number; invalid: number }>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'email',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const list = await CrmMailingListRepository.findById(listId, workspaceId)
    if (!list.ok) return list

    // Leads vinculados são validados no workspace numa única consulta.
    const leadIds = [
      ...new Set(dto.members.flatMap((m) => (m.leadId ? [m.leadId] : []))),
    ]
    const snapshotByLead = new Map<string, LeadSnapshot>()
    if (leadIds.length > 0) {
      const snapshots = await CrmMailingListMemberRepository.findLeadSnapshots(
        workspaceId,
        leadIds,
      )
      if (!snapshots.ok) return snapshots
      for (const s of snapshots.value) snapshotByLead.set(s.leadId, s)
    }

    const seen = new Set<string>()
    const valid: typeof dto.members = []
    let invalid = 0
    for (const raw of dto.members) {
      const snapshot = raw.leadId ? snapshotByLead.get(raw.leadId) : undefined
      if (raw.leadId && !snapshot) {
        invalid += 1
        continue
      }
      const email = raw.email?.trim().toLowerCase() || undefined
      const phone = raw.phone?.trim() || undefined
      if (email && !EMAIL_PATTERN.test(email)) {
        invalid += 1
        continue
      }
      const key = email ?? phone
      if (!key) {
        invalid += 1
        continue
      }
      if (seen.has(key)) continue
      seen.add(key)
      valid.push({
        ...raw,
        email,
        phone,
        name: raw.name ?? snapshot?.name,
        company: raw.company ?? snapshot?.company ?? undefined,
        city: raw.city ?? snapshot?.city ?? undefined,
        state: raw.state ?? snapshot?.state ?? undefined,
        origin: raw.origin ?? snapshot?.origin ?? undefined,
        temperature: raw.temperature ?? snapshot?.temperature ?? undefined,
        leadStage: raw.leadStage ?? snapshot?.leadStage ?? undefined,
      })
    }
    if (valid.length === 0) {
      return err(badRequest('Nenhum contato válido para importar'))
    }

    const inserted = await CrmMailingListMemberRepository.addMany(listId, valid)
    if (!inserted.ok) return inserted

    auditMutation({
      entity: 'crm_mailing_list',
      action: 'update',
      actorId,
      targetId: listId,
      meta: { imported: inserted.value, invalid, leads: leadIds.length },
    })

    return ok({
      added: inserted.value,
      skipped: dto.members.length - invalid - inserted.value,
      invalid,
    })
  },

  async exportMembers(
    actorId: string,
    workspaceId: string,
    listId: string,
    filter: ListCrmMailingListMembersQuery = {},
  ): Promise<Result<{ filename: string; csv: string }>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'email',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const list = await CrmMailingListRepository.findById(listId, workspaceId)
    if (!list.ok) return list

    const members = await CrmMailingListMemberRepository.listByList(
      listId,
      filter,
    )
    if (!members.ok) return members

    const rows: MailingListCsvExportRow[] = members.value.map((m) => ({
      name: m.name,
      email: m.email,
      phone: m.phone,
      company: m.company,
      city: m.city,
      state: m.state,
      origin: m.origin,
      temperature: m.temperature,
      leadStage: m.leadStage,
      status: m.status,
    }))

    auditMutation({
      entity: 'crm_mailing_list',
      action: 'export',
      actorId,
      targetId: listId,
      meta: { rows: rows.length },
    })

    const slug = list.value.name
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase()
    return ok({
      filename: `${slug || 'lista'}.csv`,
      csv: mailingListMembersToCsv(rows),
    })
  },

  async memberFacets(
    actorId: string,
    workspaceId: string,
    listId: string,
  ): Promise<Result<CrmMailingListFacetsDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'email',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const list = await CrmMailingListRepository.findById(listId, workspaceId)
    if (!list.ok) return list

    return CrmMailingListMemberRepository.facets(listId)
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
          lossReason: 'NO_INTEREST',
          lossDetail: `Removido da lista "${list.value.name}" e marcado como desqualificado.`,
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
