import { auditMutation } from '@/lib/axiom/audit'
import { crmLeadNotFound, notFound } from '@/src/errors'
import { err, ok, type Result } from '@/src/lib/result'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmLeadLinksRepository } from '@/src/repositories/crm-lead-links.repository'
import type { UpdateCrmLeadLinksDTO } from '@/src/schemas/crm-lead-links.schema'
import type {
  CrmLeadLinkOptionDTO,
  CrmLeadLinksDTO,
} from '@/types/crm-lead-links'
import { assertModuleMember } from './authz'
import { CrmLeadFunnelTrigger } from './crm-lead-funnel-trigger'

async function authorize(
  actorId: string,
  workspaceId: string,
  action: 'VIEW' | 'EDIT',
) {
  return assertModuleMember(actorId, workspaceId, 'CRM', {
    resource: 'leads',
    action,
  })
}

async function read(
  workspaceId: string,
  leadId: string,
): Promise<Result<CrmLeadLinksDTO>> {
  const links = await CrmLeadLinksRepository.read(leadId, workspaceId)
  if (!links.ok) return links
  if (!links.value) return err(crmLeadNotFound())
  return ok(links.value)
}

export const CrmLeadLinksService = {
  async get(
    actorId: string,
    workspaceId: string,
    leadId: string,
  ): Promise<Result<CrmLeadLinksDTO>> {
    const membership = await authorize(actorId, workspaceId, 'VIEW')
    if (!membership.ok) return membership
    return read(workspaceId, leadId)
  },

  async update(
    actorId: string,
    workspaceId: string,
    leadId: string,
    dto: UpdateCrmLeadLinksDTO,
  ): Promise<Result<CrmLeadLinksDTO>> {
    const membership = await authorize(actorId, workspaceId, 'EDIT')
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead

    if (dto.companyId !== undefined) {
      const saved = await CrmLeadLinksRepository.setCompany(
        leadId,
        workspaceId,
        dto.companyId,
        actorId,
      )
      if (!saved.ok) return saved
      if (!saved.value.companyFound) return err(notFound('CrmCompany'))
    } else if (dto.addOpportunityId) {
      const saved = await CrmLeadLinksRepository.setOpportunityLead(
        dto.addOpportunityId,
        workspaceId,
        leadId,
      )
      if (!saved.ok) return saved
      if (!saved.value.found) return err(notFound('CrmOpportunity'))
    } else if (dto.removeOpportunityId) {
      const saved = await CrmLeadLinksRepository.setOpportunityLead(
        dto.removeOpportunityId,
        workspaceId,
        null,
        leadId,
      )
      if (!saved.ok) return saved
      if (!saved.value.found) return err(notFound('CrmOpportunity'))
    }

    auditMutation({
      entity: 'crm_lead',
      action: 'update',
      actorId,
      targetId: leadId,
      outcome: 'success',
      meta: { workspaceId, ...dto },
    })
    if (dto.addOpportunityId) {
      void CrmLeadFunnelTrigger.fire(
        { workspaceId, leadId },
        'COMMERCIAL_INTEREST',
        'opportunity_linked',
        dto.addOpportunityId,
      )
    }
    return read(workspaceId, leadId)
  },

  async options(
    actorId: string,
    workspaceId: string,
    kind: 'company' | 'opportunity',
    q: string | undefined,
  ): Promise<Result<CrmLeadLinkOptionDTO[]>> {
    const membership = await authorize(actorId, workspaceId, 'VIEW')
    if (!membership.ok) return membership
    return CrmLeadLinksRepository.options(workspaceId, kind, q)
  },
}
