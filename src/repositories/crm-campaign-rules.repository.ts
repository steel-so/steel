import type { CrmCampaignPurpose, CrmCampaignRecipient } from '@prisma/client'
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

  /** Contacts that got the campaign `before` or earlier and never engaged. */
  async findUnanswered(
    campaignId: string,
    before: Date,
    limit: number,
  ): Promise<Result<CrmCampaignRecipient[]>> {
    try {
      const rows = await prisma.crmCampaignRecipient.findMany({
        where: {
          campaignId,
          handoffAt: null,
          whatsappRepliedAt: null,
          whatsappClickedAt: null,
          emailClickedAt: null,
          unsubscribedAt: null,
          convertedAt: null,
          OR: [
            { emailSentAt: { lte: before } },
            { whatsappSentAt: { lte: before } },
          ],
        },
        take: limit,
      })
      return ok(rows)
    } catch (error) {
      return err(dbError('Failed to find unanswered recipients', error))
    }
  },

  async markHandedOff(ids: string[], at: Date): Promise<Result<void>> {
    try {
      await prisma.crmCampaignRecipient.updateMany({
        where: { id: { in: ids } },
        data: { handoffAt: at },
      })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to mark recipients handed off', error))
    }
  },

  /** Contacts of the campaign, to avoid enrolling one twice. */
  async existingContacts(
    campaignId: string,
  ): Promise<
    Result<Pick<CrmCampaignRecipient, 'personId' | 'leadId' | 'email'>[]>
  > {
    try {
      const rows = await prisma.crmCampaignRecipient.findMany({
        where: { campaignId },
        select: { personId: true, leadId: true, email: true },
      })
      return ok(rows)
    } catch (error) {
      return err(dbError('Failed to list campaign contacts', error))
    }
  },
}
