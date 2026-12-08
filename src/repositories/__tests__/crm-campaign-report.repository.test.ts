import { createId } from '@paralleldrive/cuid2'
import { describe, expect, it } from 'vitest'
import {
  seedCrmCampaign,
  seedCrmCampaignRecipient,
} from '@/src/__tests__/factories/crm-campaign.factory'
import { seedCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { seedCrmPerson } from '@/src/__tests__/factories/crm-person.factory'
import {
  seedCrmPipeline,
  seedCrmPipelineStage,
} from '@/src/__tests__/factories/crm-pipeline.factory'
import { seedCrmProposal } from '@/src/__tests__/factories/crm-proposal.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmCampaignReportRepository as Repo } from '../crm-campaign-report.repository'

async function seedBase() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  return { workspace, user }
}

const from = new Date('2026-01-01T00:00:00.000Z')
const to = new Date('2026-12-31T23:59:59.000Z')

describe('CrmCampaignReportRepository', () => {
  describe('listCampaigns()', () => {
    it('should list sent campaigns in the period, hiding drafts, deleted and out of range', async () => {
      const { workspace, user } = await seedBase()
      const startAt = new Date('2026-05-01T00:00:00.000Z')
      const sent = await seedCrmCampaign(workspace.id, user.id, {
        status: 'COMPLETED',
        startAt,
        investmentAmount: 150,
      })
      const noStart = await seedCrmCampaign(workspace.id, user.id, {
        status: 'SENDING',
        startAt: null,
      })
      await seedCrmCampaign(workspace.id, user.id, { status: 'DRAFT' })
      await seedCrmCampaign(workspace.id, user.id, {
        status: 'COMPLETED',
        startAt,
        deletedAt: new Date(),
      })
      await seedCrmCampaign(workspace.id, user.id, {
        status: 'COMPLETED',
        startAt: new Date('2020-01-01T00:00:00.000Z'),
      })
      const other = await seedWorkspace()
      await seedCrmCampaign(other.id, user.id, {
        status: 'COMPLETED',
        startAt,
      })

      const rows = expectOk(
        await Repo.listCampaigns(workspace.id, {
          from,
          to: new Date('2099-01-01T00:00:00.000Z'),
        }),
      )
      expect(rows.map((r) => r.id).sort()).toEqual([sent.id, noStart.id].sort())
      expect(rows.find((r) => r.id === sent.id)?.investmentAmount).toBe(150)
      expect(rows.find((r) => r.id === noStart.id)?.investmentAmount).toBeNull()
    })

    it('should filter by campaign ids, products and channels', async () => {
      const { workspace, user } = await seedBase()
      const startAt = new Date('2026-05-01T00:00:00.000Z')
      const product = await prisma.crmProduct.create({
        data: {
          workspaceId: workspace.id,
          name: 'Produto',
          createdById: user.id,
        },
      })
      const email = await seedCrmCampaign(workspace.id, user.id, {
        status: 'COMPLETED',
        startAt,
        emailEnabled: true,
        whatsappEnabled: false,
        productId: product.id,
      })
      const whats = await seedCrmCampaign(workspace.id, user.id, {
        status: 'COMPLETED',
        startAt,
        emailEnabled: false,
        whatsappEnabled: true,
      })

      const byIds = expectOk(
        await Repo.listCampaigns(workspace.id, {
          from,
          to,
          campaignIds: [email.id],
        }),
      )
      expect(byIds.map((r) => r.id)).toEqual([email.id])

      const byProduct = expectOk(
        await Repo.listCampaigns(workspace.id, {
          from,
          to,
          productIds: [product.id],
        }),
      )
      expect(byProduct.map((r) => r.id)).toEqual([email.id])

      const byEmail = expectOk(
        await Repo.listCampaigns(workspace.id, {
          from,
          to,
          channels: ['EMAIL'],
        }),
      )
      expect(byEmail.map((r) => r.id)).toEqual([email.id])

      const byWhats = expectOk(
        await Repo.listCampaigns(workspace.id, {
          from,
          to,
          channels: ['WHATSAPP'],
        }),
      )
      expect(byWhats.map((r) => r.id)).toEqual([whats.id])

      const noChannelFilter = expectOk(
        await Repo.listCampaigns(workspace.id, {
          from,
          to,
          channels: [],
          campaignIds: [],
          productIds: [],
        }),
      )
      expect(noChannelFilter).toHaveLength(2)
    })

    it('should return an empty list when nothing matches', async () => {
      const { workspace } = await seedBase()
      expect(
        expectOk(await Repo.listCampaigns(workspace.id, { from, to })),
      ).toEqual([])
    })
  })

  describe('countRecipients() / listRecipients()', () => {
    it('should count and list the recipients of the given campaigns', async () => {
      const { workspace, user } = await seedBase()
      const campaign = await seedCrmCampaign(workspace.id, user.id)
      const otherCampaign = await seedCrmCampaign(workspace.id, user.id)
      await seedCrmCampaignRecipient(campaign)
      await seedCrmCampaignRecipient(campaign)
      await seedCrmCampaignRecipient(otherCampaign)

      expect(expectOk(await Repo.countRecipients([campaign.id]))).toBe(2)
      expect(expectOk(await Repo.countRecipients([]))).toBe(0)
      const rows = expectOk(await Repo.listRecipients([campaign.id]))
      expect(rows).toHaveLength(2)
      expect(rows[0]?.campaignId).toBe(campaign.id)
      expect(expectOk(await Repo.listRecipients([]))).toEqual([])
    })
  })

  describe('listConversionTouches()', () => {
    it('should return only conversions that identify a lead or a person', async () => {
      const { workspace, user } = await seedBase()
      const campaign = await seedCrmCampaign(workspace.id, user.id)
      const lead = await seedCrmLead(workspace.id, user.id)
      await prisma.crmCampaignConversion.create({
        data: {
          campaignId: campaign.id,
          kind: 'FORM_SUBMISSION',
          sourceRef: createId(),
          leadId: lead.id,
        },
      })
      await prisma.crmCampaignConversion.create({
        data: {
          campaignId: campaign.id,
          kind: 'FORM_SUBMISSION',
          sourceRef: createId(),
        },
      })

      const rows = expectOk(await Repo.listConversionTouches([campaign.id]))
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        campaignId: campaign.id,
        leadId: lead.id,
        personId: null,
      })
      expect(rows[0]?.at).toBeInstanceOf(Date)
    })
  })

  describe('listTouches()', () => {
    it('should return the earliest send plus conversions for leads and people', async () => {
      const { workspace, user } = await seedBase()
      const campaign = await seedCrmCampaign(workspace.id, user.id)
      const lead = await seedCrmLead(workspace.id, user.id)
      const person = await seedCrmPerson(workspace.id, user.id)
      const emailAt = new Date('2026-03-02T10:00:00.000Z')
      const whatsAt = new Date('2026-03-01T10:00:00.000Z')
      await seedCrmCampaignRecipient(campaign, {
        leadId: lead.id,
        emailSentAt: emailAt,
        whatsappSentAt: whatsAt,
      })
      await seedCrmCampaignRecipient(campaign, {
        personId: person.id,
        emailSentAt: emailAt,
      })
      await seedCrmCampaignRecipient(campaign, {
        leadId: lead.id,
        emailSentAt: null,
      })
      await prisma.crmCampaignConversion.create({
        data: {
          campaignId: campaign.id,
          kind: 'FORM_SUBMISSION',
          sourceRef: createId(),
          personId: person.id,
        },
      })

      const touches = expectOk(
        await Repo.listTouches(workspace.id, [lead.id], [person.id]),
      )
      expect(touches).toHaveLength(3)
      const leadTouch = touches.find((t) => t.leadId === lead.id)
      expect(leadTouch?.at).toEqual(whatsAt)
      expect(touches.filter((t) => t.personId === person.id)).toHaveLength(2)
    })

    it('should ignore campaigns that were deleted and empty inputs', async () => {
      const { workspace, user } = await seedBase()
      const campaign = await seedCrmCampaign(workspace.id, user.id, {
        deletedAt: new Date(),
      })
      const lead = await seedCrmLead(workspace.id, user.id)
      await seedCrmCampaignRecipient(campaign, {
        leadId: lead.id,
        emailSentAt: new Date(),
      })

      expect(
        expectOk(await Repo.listTouches(workspace.id, [lead.id], [])),
      ).toEqual([])
      expect(expectOk(await Repo.listTouches(workspace.id, [], []))).toEqual([])
    })
  })

  describe('listLeads()', () => {
    it('should find leads by id and by the person they were converted into', async () => {
      const { workspace, user } = await seedBase()
      const person = await seedCrmPerson(workspace.id, user.id)
      const direct = await seedCrmLead(workspace.id, user.id, { source: 'ads' })
      const converted = await prisma.crmLead.create({
        data: {
          name: 'Convertido',
          workspaceId: workspace.id,
          createdById: user.id,
          convertedPersonId: person.id,
          closedAmount: 99,
        },
      })
      await seedCrmLead(workspace.id, user.id, { deletedAt: new Date() })

      const rows = expectOk(
        await Repo.listLeads(workspace.id, [direct.id], [person.id]),
      )
      expect(rows.map((r) => r.id).sort()).toEqual(
        [direct.id, converted.id].sort(),
      )
      expect(rows.find((r) => r.id === converted.id)?.closedAmount).toBe(99)
      expect(rows.find((r) => r.id === direct.id)?.closedAmount).toBeNull()
      expect(expectOk(await Repo.listLeads(workspace.id, [], []))).toEqual([])
    })
  })

  describe('listTeamMemberIds()', () => {
    it('should return distinct member ids of the workspace teams', async () => {
      const { workspace, user } = await seedBase()
      const other = await seedUser()
      const team = await prisma.whatsAppTeam.create({
        data: { workspaceId: workspace.id, name: 'Time A' },
      })
      const team2 = await prisma.whatsAppTeam.create({
        data: { workspaceId: workspace.id, name: 'Time B' },
      })
      await prisma.whatsAppTeamMember.createMany({
        data: [
          { teamId: team.id, userId: user.id },
          { teamId: team2.id, userId: user.id },
          { teamId: team2.id, userId: other.id },
        ],
      })

      const ids = expectOk(
        await Repo.listTeamMemberIds(workspace.id, [team.id, team2.id]),
      )
      expect(ids.sort()).toEqual([user.id, other.id].sort())

      const foreign = await seedWorkspace()
      expect(
        expectOk(await Repo.listTeamMemberIds(foreign.id, [team.id])),
      ).toEqual([])
    })
  })

  describe('listCustomerStatusByLead()', () => {
    it('should group customer statuses by source lead', async () => {
      const { workspace, user } = await seedBase()
      const lead = await seedCrmLead(workspace.id, user.id)
      const personA = await seedCrmPerson(workspace.id, user.id)
      const personB = await seedCrmPerson(workspace.id, user.id)
      const personC = await seedCrmPerson(workspace.id, user.id)
      await prisma.crmCustomer.create({
        data: {
          workspaceId: workspace.id,
          personId: personA.id,
          sourceLeadId: lead.id,
          status: 'ACTIVE',
        },
      })
      await prisma.crmCustomer.create({
        data: {
          workspaceId: workspace.id,
          personId: personB.id,
          sourceLeadId: lead.id,
          status: 'INACTIVE',
        },
      })
      await prisma.crmCustomer.create({
        data: { workspaceId: workspace.id, personId: personC.id },
      })

      const map = expectOk(
        await Repo.listCustomerStatusByLead(workspace.id, [lead.id]),
      )
      expect(map.size).toBe(1)
      expect(map.get(lead.id)?.sort()).toEqual(['ACTIVE', 'INACTIVE'])
      expect(
        expectOk(await Repo.listCustomerStatusByLead(workspace.id, [])).size,
      ).toBe(0)
    })
  })

  describe('listOpportunities()', () => {
    it('should map the stage category into won/lost dates and amount', async () => {
      const { workspace, user } = await seedBase()
      const lead = await seedCrmLead(workspace.id, user.id)
      const person = await seedCrmPerson(workspace.id, user.id)
      const pipeline = await seedCrmPipeline(workspace.id, user.id)
      const open = await seedCrmPipelineStage(pipeline.id, { category: 'OPEN' })
      const won = await seedCrmPipelineStage(pipeline.id, { category: 'WON' })
      const lost = await seedCrmPipelineStage(pipeline.id, { category: 'LOST' })
      const base = {
        workspaceId: workspace.id,
        createdById: user.id,
        pipelineId: pipeline.id,
      }
      const wonAt = new Date('2026-04-01T00:00:00.000Z')
      const opOpen = await prisma.crmOpportunity.create({
        data: { ...base, name: 'A', stageId: open.id, leadId: lead.id },
      })
      const opWon = await prisma.crmOpportunity.create({
        data: {
          ...base,
          name: 'B',
          stageId: won.id,
          leadId: lead.id,
          amount: 500,
          wonAt,
        },
      })
      const opWonNoDate = await prisma.crmOpportunity.create({
        data: {
          ...base,
          name: 'B2',
          stageId: won.id,
          pointOfContactId: person.id,
        },
      })
      const opLost = await prisma.crmOpportunity.create({
        data: {
          ...base,
          name: 'C',
          stageId: lost.id,
          leadId: lead.id,
          stageChangedAt: new Date('2026-05-01T00:00:00.000Z'),
        },
      })
      const opLostNoDate = await prisma.crmOpportunity.create({
        data: { ...base, name: 'C2', stageId: lost.id, leadId: lead.id },
      })

      const rows = expectOk(
        await Repo.listOpportunities(workspace.id, [lead.id], [person.id]),
      )
      const byId = new Map(rows.map((r) => [r.id, r]))
      expect(rows).toHaveLength(5)
      expect(byId.get(opOpen.id)).toMatchObject({
        category: 'OPEN',
        amount: 0,
        wonAt: null,
        lostAt: null,
      })
      expect(byId.get(opWon.id)).toMatchObject({ amount: 500, wonAt })
      expect(byId.get(opWonNoDate.id)?.wonAt).toBeInstanceOf(Date)
      expect(byId.get(opLost.id)?.lostAt).toEqual(
        new Date('2026-05-01T00:00:00.000Z'),
      )
      expect(byId.get(opLostNoDate.id)?.lostAt).toBeInstanceOf(Date)
      expect(
        expectOk(await Repo.listOpportunities(workspace.id, [], [])),
      ).toEqual([])
    })
  })

  describe('listSentProposals()', () => {
    it('should return only sent proposals attached to the opportunities or leads', async () => {
      const { workspace, user } = await seedBase()
      const lead = await seedCrmLead(workspace.id, user.id)
      const pipeline = await seedCrmPipeline(workspace.id, user.id)
      const stage = await seedCrmPipelineStage(pipeline.id)
      const opportunity = await prisma.crmOpportunity.create({
        data: {
          name: 'Op',
          workspaceId: workspace.id,
          createdById: user.id,
          pipelineId: pipeline.id,
          stageId: stage.id,
        },
      })
      const byOpportunity = await seedCrmProposal(workspace.id, user.id, {
        opportunityId: opportunity.id,
      })
      const byLead = await seedCrmProposal(workspace.id, user.id, {
        leadId: lead.id,
      })
      await seedCrmProposal(workspace.id, user.id, { leadId: lead.id })
      await prisma.crmProposal.updateMany({
        where: { id: { in: [byOpportunity.id, byLead.id] } },
        data: { sentAt: new Date('2026-06-01T00:00:00.000Z') },
      })

      const rows = expectOk(
        await Repo.listSentProposals(workspace.id, [opportunity.id], [lead.id]),
      )
      expect(rows.map((r) => r.id).sort()).toEqual(
        [byOpportunity.id, byLead.id].sort(),
      )
      expect(
        expectOk(await Repo.listSentProposals(workspace.id, [], [])),
      ).toEqual([])
    })
  })
})
