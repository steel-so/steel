import type { Prisma } from '@prisma/client'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import type { ConversationInsights } from '@/src/lib/whatsapp/conversation-insights'
import { dbError } from './db-error'

export interface ConversationContactIdentity {
  waId: string
  personEmails: string[]
}

export const WhatsAppConversationInsightsRepository = {
  async findContactIdentity(
    workspaceId: string,
    contactId: string,
  ): Promise<Result<ConversationContactIdentity | null>> {
    try {
      const contact = await prisma.whatsAppContact.findFirst({
        where: { id: contactId, workspaceId },
        select: { waId: true, crmPerson: { select: { emails: true } } },
      })
      if (!contact) return ok(null)
      return ok({
        waId: contact.waId,
        personEmails: contact.crmPerson?.emails ?? [],
      })
    } catch (error) {
      return err(dbError('Failed to find whatsapp contact identity', error))
    }
  },

  /** Most recent campaign that sent a WhatsApp message to this number. */
  async findLatestCampaignId(
    workspaceId: string,
    waId: string,
    before: Date,
  ): Promise<Result<string | null>> {
    try {
      const recipient = await prisma.crmCampaignRecipient.findFirst({
        where: {
          workspaceId,
          waId,
          whatsappSentAt: { not: null, lte: before },
        },
        orderBy: { whatsappSentAt: 'desc' },
        select: { campaignId: true },
      })
      return ok(recipient?.campaignId ?? null)
    } catch (error) {
      return err(dbError('Failed to find latest campaign of a number', error))
    }
  },

  async listActiveProducts(
    workspaceId: string,
  ): Promise<Result<{ id: string; name: string }[]>> {
    try {
      const products = await prisma.crmProduct.findMany({
        where: { workspaceId, active: true },
        select: { id: true, name: true },
        orderBy: { position: 'asc' },
        take: 100,
      })
      return ok(products)
    } catch (error) {
      return err(dbError('Failed to list CRM products', error))
    }
  },

  async saveInsights(
    conversationId: string,
    insights: ConversationInsights,
  ): Promise<Result<void>> {
    try {
      await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: {
          aiInsights: insights as unknown as Prisma.InputJsonValue,
          aiInsightsAt: new Date(),
        },
      })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to save conversation insights', error))
    }
  },

  async addLeadInterestProduct(
    leadId: string,
    productId: string,
  ): Promise<Result<void>> {
    try {
      await prisma.crmLeadInterestProduct.upsert({
        where: { leadId_productId: { leadId, productId } },
        create: { leadId, productId },
        update: {},
      })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to add lead interest product', error))
    }
  },
}
