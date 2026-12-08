import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  seedCrmCampaign,
  seedCrmCampaignRecipient,
} from '@/src/__tests__/factories/crm-campaign.factory'
import { seedCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { seedCrmOpportunity } from '@/src/__tests__/factories/crm-opportunity.factory'
import {
  seedCrmPipeline,
  seedCrmPipelineStage,
} from '@/src/__tests__/factories/crm-pipeline.factory'
import { seedCrmProduct } from '@/src/__tests__/factories/crm-product.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmCampaignRulesRepository } from '../crm-campaign-rules.repository'

afterEach(() => {
  vi.restoreAllMocks()
})

type Keys = Record<'personId' | 'leadId' | 'email' | 'waId', string | null>

const NO_KEYS: Keys = { personId: null, leadId: null, email: null, waId: null }

describe('CrmCampaignRulesRepository', () => {
  describe('hasActiveNegotiation()', () => {
    it('should be true only for an open deal of the lead that sells the product', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const lead = await seedCrmLead(workspace.id, user.id)
      const product = await seedCrmProduct(workspace.id, user.id)
      const pipeline = await seedCrmPipeline(workspace.id, user.id)
      const open = await seedCrmPipelineStage(pipeline.id, {
        category: 'OPEN',
      })
      const deal = await seedCrmOpportunity(
        workspace.id,
        user.id,
        pipeline.id,
        open.id,
      )
      await prisma.crmOpportunity.update({
        where: { id: deal.id },
        data: { leadId: lead.id },
      })

      expect(
        expectOk(
          await CrmCampaignRulesRepository.hasActiveNegotiation(
            workspace.id,
            lead.id,
            product.id,
          ),
        ),
      ).toBe(false)

      await prisma.crmOpportunityLineItem.create({
        data: { opportunityId: deal.id, name: 'Item', productId: product.id },
      })
      expect(
        expectOk(
          await CrmCampaignRulesRepository.hasActiveNegotiation(
            workspace.id,
            lead.id,
            product.id,
          ),
        ),
      ).toBe(true)
    })
  })

  describe('countAttempts()', () => {
    it('should return 0 without contact keys', async () => {
      expect(
        expectOk(
          await CrmCampaignRulesRepository.countAttempts(
            'w',
            NO_KEYS,
            'SALES',
            new Date(),
          ),
        ),
      ).toBe(0)
    })

    it('should count e-mail and whatsapp sends of campaigns with the same purpose', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const lead = await seedCrmLead(workspace.id, user.id)
      const sales = await seedCrmCampaign(workspace.id, user.id, {
        purpose: 'SALES',
      })
      const relationship = await seedCrmCampaign(workspace.id, user.id, {
        purpose: 'RELATIONSHIP',
      })
      const now = new Date()
      await seedCrmCampaignRecipient(sales, {
        email: 'a@example.com',
        waId: '5511999990000',
        leadId: lead.id,
        emailSentAt: now,
        whatsappSentAt: now,
      })
      await seedCrmCampaignRecipient(relationship, {
        email: 'a@example.com',
        emailSentAt: now,
      })
      const since = new Date(now.getTime() - 60_000)

      const count = async (keys: Partial<Keys>) =>
        expectOk(
          await CrmCampaignRulesRepository.countAttempts(
            workspace.id,
            { ...NO_KEYS, ...keys },
            'SALES',
            since,
          ),
        )

      expect(await count({ email: 'a@example.com' })).toBe(2)
      expect(await count({ waId: '5511999990000' })).toBe(2)
      expect(await count({ leadId: lead.id })).toBe(2)
      expect(await count({ personId: 'nobody' })).toBe(0)
    })
  })

  describe('recipients helpers', () => {
    it('should find unanswered recipients, mark them handed off and list contacts', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const campaign = await seedCrmCampaign(workspace.id, user.id)
      const sentAt = new Date('2026-01-01T00:00:00Z')
      const unanswered = await seedCrmCampaignRecipient(campaign, {
        emailSentAt: sentAt,
      })
      await seedCrmCampaignRecipient(campaign, {
        emailSentAt: sentAt,
        whatsappRepliedAt: sentAt,
      })
      await seedCrmCampaignRecipient(campaign, {
        whatsappSentAt: new Date('2026-06-01T00:00:00Z'),
      })

      const found = expectOk(
        await CrmCampaignRulesRepository.findUnanswered(
          campaign.id,
          new Date('2026-02-01T00:00:00Z'),
          10,
        ),
      )
      expect(found.map((r) => r.id)).toEqual([unanswered.id])

      expectOk(
        await CrmCampaignRulesRepository.markHandedOff(
          [unanswered.id],
          new Date(),
        ),
      )
      expect(
        expectOk(
          await CrmCampaignRulesRepository.findUnanswered(
            campaign.id,
            new Date('2026-02-01T00:00:00Z'),
            10,
          ),
        ),
      ).toHaveLength(0)
      expect(
        expectOk(
          await CrmCampaignRulesRepository.existingContacts(campaign.id),
        ),
      ).toHaveLength(3)
    })
  })

  it('should return DATABASE_ERROR when a query throws', async () => {
    const boom = new Error('boom')
    vi.spyOn(prisma.crmOpportunity, 'count').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmCampaignRecipient, 'count').mockRejectedValue(boom)
    vi.spyOn(prisma.crmCampaignRecipient, 'findMany').mockRejectedValue(boom)
    vi.spyOn(prisma.crmCampaignRecipient, 'updateMany').mockRejectedValueOnce(
      boom,
    )

    expectErr(
      await CrmCampaignRulesRepository.hasActiveNegotiation('w', 'l', 'p'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmCampaignRulesRepository.countAttempts(
        'w',
        { ...NO_KEYS, email: 'x@example.com' },
        'SALES',
        new Date(),
      ),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmCampaignRulesRepository.findUnanswered('c', new Date(), 1),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmCampaignRulesRepository.markHandedOff(['i'], new Date()),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmCampaignRulesRepository.existingContacts('c'),
      'DATABASE_ERROR',
    )
  })
})
