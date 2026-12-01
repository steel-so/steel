import { logFields } from '@/lib/axiom/log-fields'
import { logger } from '@/lib/axiom/logger'
import { prisma } from '@/src/lib/prisma'
import { CrmCompanyRepository } from '@/src/repositories/crm-company.repository'

/**
 * Links an imported Apollo lead to a CRM company, creating the company when
 * the workspace does not have one with that name yet (case-insensitive).
 * Best effort: the lead is already saved, so a failure only logs.
 */
export async function linkApolloLeadCompany(input: {
  workspaceId: string
  createdById: string
  leadId: string
  companyName: string | null | undefined
}): Promise<void> {
  const name = input.companyName?.trim().slice(0, 200)
  if (!name) return
  try {
    let company = await prisma.crmCompany.findFirst({
      where: {
        workspaceId: input.workspaceId,
        deletedAt: null,
        name: { equals: name, mode: 'insensitive' },
      },
      select: { id: true },
    })
    if (!company) {
      const created = await CrmCompanyRepository.create({
        workspaceId: input.workspaceId,
        createdById: input.createdById,
        name,
      })
      if (!created.ok) return
      company = { id: created.value.id }
    }
    await prisma.crmLead.updateMany({
      where: { id: input.leadId, workspaceId: input.workspaceId },
      data: { companyId: company.id },
    })
  } catch (error) {
    logger.warn(
      'crm.apollo.company_link_failed',
      logFields(
        { component: 'CrmApolloCompany', workspaceId: input.workspaceId },
        { leadId: input.leadId, error: String(error) },
      ),
    )
  }
}
