import { ok, type Result } from '@/src/lib/result'
import { CrmCompanyRepository } from '@/src/repositories/crm-company.repository'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmOpportunityRepository } from '@/src/repositories/crm-opportunity.repository'
import { CrmPersonRepository } from '@/src/repositories/crm-person.repository'
import { assertMember } from './authz'

export interface CrmLinkedRecords {
  companyId?: string | null
  personId?: string | null
  opportunityId?: string | null
  leadId?: string | null
  /** Assignee or owner: must be a member of the workspace. */
  memberId?: string | null
}

/**
 * The ids a record links to must belong to its workspace: a foreign key only
 * proves that the row exists somewhere. With `current`, links that did not
 * change are left alone, so a record whose company was removed stays editable.
 */
export async function assertLinkedRecords(
  workspaceId: string,
  links: CrmLinkedRecords,
  current: CrmLinkedRecords = {},
): Promise<Result<true>> {
  const lookups = {
    companyId: (id: string) => CrmCompanyRepository.findById(id, workspaceId),
    personId: (id: string) => CrmPersonRepository.findById(id, workspaceId),
    opportunityId: (id: string) =>
      CrmOpportunityRepository.findById(id, workspaceId),
    leadId: (id: string) => CrmLeadRepository.findById(id, workspaceId),
    memberId: (id: string) => assertMember(id, workspaceId),
  }
  for (const key of Object.keys(lookups) as (keyof CrmLinkedRecords)[]) {
    const id = links[key]
    if (!id || id === current[key]) continue
    const found: Result<unknown> = await lookups[key](id)
    if (!found.ok) return found
  }
  return ok(true)
}
