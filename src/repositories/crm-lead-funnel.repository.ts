import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { CrmLeadRepository } from './crm-lead.repository'
import { dbError } from './db-error'

export interface CrmLeadFunnelRef {
  workspaceId: string
  leadId?: string | null
  opportunityId?: string | null
  documentId?: string | null
  personId?: string | null
  companyId?: string | null
  phone?: string | null
  email?: string | null
}

function phoneVariants(phone: string): string[] {
  const digits = phone.replace(/\D/g, '')
  if (!digits) return []
  return digits.startsWith('55') && digits.length > 11
    ? [digits, digits.slice(2)]
    : [digits]
}

const OPEN_LEAD = {
  deletedAt: null,
  stage: { notIn: ['WON', 'LOST'] as ('WON' | 'LOST')[] },
}

export const CrmLeadFunnelRepository = {
  /**
   * The lead a record belongs to, by the strongest link available: the lead
   * itself, its opportunity, the document, the converted person, a phone or
   * e-mail of an open lead, and last the linked company.
   */
  async findLeadId(ref: CrmLeadFunnelRef): Promise<Result<string | null>> {
    const { workspaceId } = ref
    try {
      if (ref.leadId) return ok(ref.leadId)

      if (ref.opportunityId) {
        const row = await prisma.crmOpportunity.findFirst({
          where: { id: ref.opportunityId, workspaceId },
          select: { leadId: true },
        })
        if (row?.leadId) return ok(row.leadId)
      }

      if (ref.documentId) {
        const row = await prisma.document.findFirst({
          where: { id: ref.documentId, workspaceId, kind: 'PROPOSAL' },
          select: { leadId: true, opportunity: { select: { leadId: true } } },
        })
        const viaDocument = row?.leadId ?? row?.opportunity?.leadId
        if (viaDocument) return ok(viaDocument)
      }

      if (ref.personId) {
        const row = await prisma.crmLead.findFirst({
          where: { workspaceId, convertedPersonId: ref.personId, ...OPEN_LEAD },
          orderBy: { updatedAt: 'desc' },
          select: { id: true },
        })
        if (row) return ok(row.id)
      }

      const phones = ref.phone ? phoneVariants(ref.phone) : []
      const emails = ref.email ? [ref.email.trim().toLowerCase()] : []
      if (phones.length > 0 || emails.length > 0) {
        const found = await CrmLeadRepository.findOpenByContacts(workspaceId, {
          emails,
          phones,
        })
        if (found.ok && found.value) return ok(found.value.id)
      }

      if (ref.companyId) {
        const row = await prisma.crmLead.findFirst({
          where: { workspaceId, companyId: ref.companyId, ...OPEN_LEAD },
          orderBy: { updatedAt: 'desc' },
          select: { id: true },
        })
        if (row) return ok(row.id)
      }
      return ok(null)
    } catch (error) {
      return err(dbError('Failed to resolve the lead of a funnel event', error))
    }
  },
}
