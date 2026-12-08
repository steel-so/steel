import type { CrmCampaignPurpose } from '@prisma/client'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

export interface ContactKeys {
  personId: string | null
  leadId: string | null
  email: string | null
  waId: string | null
}

function contactFilter(keys: ContactKeys) {
  return [
    ...(keys.personId ? [{ personId: keys.personId }] : []),
    ...(keys.leadId ? [{ leadId: keys.leadId }] : []),
    ...(keys.email ? [{ email: keys.email }] : []),
    ...(keys.waId ? [{ waId: keys.waId }] : []),
  ]
}

export const CrmCampaignRulesRepository = {
  /** An open deal of the lead that sells the product. */
  async hasActiveNegotiation(
    workspaceId: string,
    leadId: string,
    productId: string,
  ): Promise<Result<boolean>> {
    try {
      const count = await prisma.crmOpportunity.count({
        where: {
          workspaceId,
          leadId,
          deletedAt: null,
          stage: { category: 'OPEN' },
          lineItems: { some: { productId } },
        },
      })
      return ok(count > 0)
    } catch (error) {
      return err(dbError('Failed to check active negotiation', error))
    }
  },

  /** Messages sent to the contact by campaigns of the same purpose. */
  async countAttempts(
    workspaceId: string,
    keys: ContactKeys,
    purpose: CrmCampaignPurpose,
    since: Date,
  ): Promise<Result<number>> {
    const or = contactFilter(keys)
    if (or.length === 0) return ok(0)
    try {
      const base = { workspaceId, OR: or, campaign: { purpose } }
      const [emails, whatsapps] = await Promise.all([
        prisma.crmCampaignRecipient.count({
          where: { ...base, emailSentAt: { gte: since } },
        }),
        prisma.crmCampaignRecipient.count({
          where: { ...base, whatsappSentAt: { gte: since } },
        }),
      ])
      return ok(emails + whatsapps)
    } catch (error) {
      return err(dbError('Failed to count campaign attempts', error))
    }
  },
}
