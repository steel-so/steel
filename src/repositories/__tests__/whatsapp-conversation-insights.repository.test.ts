import { describe, expect, it } from 'vitest'
import {
  seedCrmCampaign,
  seedCrmCampaignRecipient,
} from '@/src/__tests__/factories/crm-campaign.factory'
import { seedCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { seedCrmPerson } from '@/src/__tests__/factories/crm-person.factory'
import { seedCrmProduct } from '@/src/__tests__/factories/crm-product.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { WhatsAppConversationInsightsRepository } from '../whatsapp-conversation-insights.repository'

let counter = 0

async function seedConversation() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  counter += 1
  const connection = await prisma.whatsAppConnection.create({
    data: {
      workspaceId: workspace.id,
      provider: 'ZAPI',
      label: 'Suporte',
      phoneNumber: '5511999999999',
      zapiInstanceId: `insights-instance-${counter}`,
      encryptedZapiToken: 'enc:token',
      createdById: user.id,
    },
  })
  const contact = await prisma.whatsAppContact.create({
    data: {
      workspaceId: workspace.id,
      waId: '5511988887777',
      name: 'Maria',
    },
  })
  const conversation = await prisma.whatsAppConversation.create({
    data: {
      workspaceId: workspace.id,
      connectionId: connection.id,
      contactId: contact.id,
    },
  })
  return { workspace, user, contact, conversation }
}

describe('WhatsAppConversationInsightsRepository', () => {
  describe('findContactIdentity()', () => {
    it('should return the emails of the linked CRM person', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const person = await seedCrmPerson(workspace.id, user.id, {
        emails: ['maria@example.com'],
      })
      const contact = await prisma.whatsAppContact.create({
        data: {
          workspaceId: workspace.id,
          waId: '5511977776666',
          name: 'Maria',
          crmPersonId: person.id,
        },
      })

      const result = expectOk(
        await WhatsAppConversationInsightsRepository.findContactIdentity(
          workspace.id,
          contact.id,
        ),
      )

      expect(result).toEqual({
        waId: '5511977776666',
        personEmails: ['maria@example.com'],
      })
    })

    it('should return null for an unknown contact or another workspace', async () => {
      const { contact } = await seedConversation()
      const other = await seedWorkspace()

      const foreign = expectOk(
        await WhatsAppConversationInsightsRepository.findContactIdentity(
          other.id,
          contact.id,
        ),
      )

      expect(foreign).toBeNull()
    })
  })

  describe('findLatestCampaignId()', () => {
    it('should return the most recent campaign sent before the cutoff', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const older = await seedCrmCampaign(workspace.id, user.id)
      const newer = await seedCrmCampaign(workspace.id, user.id)
      const afterCutoff = await seedCrmCampaign(workspace.id, user.id)
      const waId = '5511988887777'
      await seedCrmCampaignRecipient(older, {
        waId,
        whatsappSentAt: new Date('2026-10-01T10:00:00.000Z'),
      })
      await seedCrmCampaignRecipient(newer, {
        waId,
        whatsappSentAt: new Date('2026-10-05T10:00:00.000Z'),
      })
      await seedCrmCampaignRecipient(afterCutoff, {
        waId,
        whatsappSentAt: new Date('2026-10-20T10:00:00.000Z'),
      })

      const result = expectOk(
        await WhatsAppConversationInsightsRepository.findLatestCampaignId(
          workspace.id,
          waId,
          new Date('2026-10-10T00:00:00.000Z'),
        ),
      )

      expect(result).toBe(newer.id)
    })
  })

  describe('listActiveProducts()', () => {
    it('should list only active products of the workspace by position', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      await seedCrmProduct(workspace.id, user.id, { name: 'B', position: 2 })
      await seedCrmProduct(workspace.id, user.id, { name: 'A', position: 1 })
      await seedCrmProduct(workspace.id, user.id, {
        name: 'Inativo',
        active: false,
      })

      const result = expectOk(
        await WhatsAppConversationInsightsRepository.listActiveProducts(
          workspace.id,
        ),
      )

      expect(result.map((p) => p.name)).toEqual(['A', 'B'])
    })
  })

  describe('addLeadInterestProduct()', () => {
    it('should link a product to a lead idempotently', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const lead = await seedCrmLead(workspace.id, user.id)
      const product = await seedCrmProduct(workspace.id, user.id)

      expectOk(
        await WhatsAppConversationInsightsRepository.addLeadInterestProduct(
          lead.id,
          product.id,
        ),
      )
      expectOk(
        await WhatsAppConversationInsightsRepository.addLeadInterestProduct(
          lead.id,
          product.id,
        ),
      )

      expect(await prisma.crmLeadInterestProduct.count()).toBe(1)
    })
  })
})
