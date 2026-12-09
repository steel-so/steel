import { createId } from '@paralleldrive/cuid2'
import { describe, expect, it } from 'vitest'
import {
  seedCrmCampaign,
  seedCrmCampaignRecipient,
} from '@/src/__tests__/factories/crm-campaign.factory'
import { seedCrmCompany } from '@/src/__tests__/factories/crm-company.factory'
import { seedCrmForm } from '@/src/__tests__/factories/crm-form.factory'
import { seedCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { seedCrmPerson } from '@/src/__tests__/factories/crm-person.factory'
import {
  seedCrmPipeline,
  seedCrmPipelineStage,
} from '@/src/__tests__/factories/crm-pipeline.factory'
import { seedCrmProduct } from '@/src/__tests__/factories/crm-product.factory'
import { seedCrmProposal } from '@/src/__tests__/factories/crm-proposal.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmLeadLinksRepository as Repo } from '../crm-lead-links.repository'

async function seedBase() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  const pipeline = await seedCrmPipeline(workspace.id, user.id)
  const stage = await seedCrmPipelineStage(pipeline.id, { probability: 40 })
  return { workspace, user, pipeline, stage }
}

describe('CrmLeadLinksRepository', () => {
  describe('read()', () => {
    it('should return null for a missing, deleted or foreign lead', async () => {
      const { workspace, user } = await seedBase()
      const other = await seedWorkspace()
      const lead = await seedCrmLead(workspace.id, user.id)
      const deleted = await seedCrmLead(workspace.id, user.id, {
        deletedAt: new Date(),
      })

      expect(expectOk(await Repo.read('missing', workspace.id))).toBeNull()
      expect(expectOk(await Repo.read(lead.id, other.id))).toBeNull()
      expect(expectOk(await Repo.read(deleted.id, workspace.id))).toBeNull()
    })

    it('should return an empty overview for a bare lead', async () => {
      const { workspace, user } = await seedBase()
      const lead = await seedCrmLead(workspace.id, user.id)

      const links = expectOk(await Repo.read(lead.id, workspace.id))
      expect(links).toMatchObject({
        company: null,
        person: null,
        opportunities: [],
        proposals: [],
        campaigns: [],
        interestProducts: [],
        notes: { total: 0, latest: [] },
        score: { total: 0, events: 0 },
        origin: { formName: null, adHeadline: null, adSourceType: null },
      })
    })

    it('should gather everything linked to the lead', async () => {
      const { workspace, user, pipeline, stage } = await seedBase()
      const company = await seedCrmCompany(workspace.id, user.id, {
        name: 'Acme',
      })
      const person = await seedCrmPerson(workspace.id, user.id, {
        name: 'Ana',
      })
      const product = await seedCrmProduct(workspace.id, user.id)
      const lead = await prisma.crmLead.create({
        data: {
          name: 'Lead',
          workspaceId: workspace.id,
          createdById: user.id,
          companyId: company.id,
          convertedPersonId: person.id,
          score: 15,
        },
      })
      const closeDate = new Date('2026-09-01T00:00:00.000Z')
      await prisma.crmOpportunity.create({
        data: {
          name: 'Com valor',
          workspaceId: workspace.id,
          createdById: user.id,
          pipelineId: pipeline.id,
          stageId: stage.id,
          leadId: lead.id,
          amount: 1000,
          productId: product.id,
          closeDate,
        },
      })
      await prisma.crmOpportunity.create({
        data: {
          name: 'Sem valor',
          workspaceId: workspace.id,
          createdById: user.id,
          pipelineId: pipeline.id,
          stageId: stage.id,
          leadId: lead.id,
          probability: 90,
        },
      })
      await prisma.crmOpportunity.create({
        data: {
          name: 'Apagada',
          workspaceId: workspace.id,
          createdById: user.id,
          pipelineId: pipeline.id,
          stageId: stage.id,
          leadId: lead.id,
          deletedAt: new Date(),
        },
      })
      const proposal = await seedCrmProposal(workspace.id, user.id, {
        leadId: lead.id,
      })
      await seedCrmProposal(workspace.id, user.id, {
        leadId: lead.id,
        deletedAt: new Date(),
      })
      await prisma.crmLeadInterestProduct.create({
        data: { leadId: lead.id, productId: product.id },
      })
      for (let i = 0; i < 5; i += 1) {
        await prisma.crmNote.create({
          data: {
            workspaceId: workspace.id,
            createdById: user.id,
            leadId: lead.id,
            title: `Nota ${i}`,
            body: `Corpo ${i}\nsegunda linha`,
          },
        })
      }
      await prisma.crmNote.create({
        data: {
          workspaceId: workspace.id,
          createdById: user.id,
          leadId: lead.id,
          deletedAt: new Date(),
        },
      })
      await prisma.crmLeadScoreEvent.create({
        data: {
          workspaceId: workspace.id,
          leadId: lead.id,
          ruleId: 'rule-1',
          eventKey: 'k',
          points: 15,
        },
      })

      const campaign = await seedCrmCampaign(workspace.id, user.id, {
        name: 'Camp',
      })
      await seedCrmCampaignRecipient(campaign, {
        leadId: lead.id,
        emailStatus: 'SENT',
        emailSentAt: new Date('2026-05-01T00:00:00.000Z'),
        convertedAt: new Date('2026-05-02T00:00:00.000Z'),
      })
      const campaign2 = await seedCrmCampaign(workspace.id, user.id)
      await seedCrmCampaignRecipient(campaign2, {
        leadId: lead.id,
        whatsappStatus: 'SENT',
        whatsappSentAt: new Date('2026-06-01T00:00:00.000Z'),
      })
      const campaign3 = await seedCrmCampaign(workspace.id, user.id)
      await seedCrmCampaignRecipient(campaign3, { leadId: lead.id })

      const form = await seedCrmForm(workspace.id, user.id, { name: 'Contato' })
      await prisma.crmFormSubmission.create({
        data: {
          formId: form.id,
          values: {},
          action: 'LEAD',
          createdLeadId: lead.id,
        },
      })
      await prisma.whatsAppAdReferral.create({
        data: {
          workspaceId: workspace.id,
          contactId: createId(),
          conversationId: createId(),
          providerMessageId: createId(),
          sourceType: 'ad',
          sourceId: 'ad-1',
          headline: 'Oferta',
          leadId: lead.id,
        },
      })

      const links = expectOk(await Repo.read(lead.id, workspace.id))
      expect(links).not.toBeNull()
      expect(links?.company).toEqual({ id: company.id, name: 'Acme' })
      expect(links?.person).toEqual({ id: person.id, name: 'Ana' })
      expect(links?.opportunities).toHaveLength(2)
      const withValue = links?.opportunities.find((o) => o.name === 'Com valor')
      expect(withValue).toMatchObject({
        amount: 1000,
        productId: product.id,
        closeDate: closeDate.toISOString(),
        stageCategory: 'OPEN',
        probability: 40,
        weightedAmount: 400,
      })
      expect(withValue?.productName).toBeTruthy()
      const noValue = links?.opportunities.find((o) => o.name === 'Sem valor')
      expect(noValue).toMatchObject({
        amount: null,
        closeDate: null,
        productName: null,
        probability: 90,
      })
      expect(links?.proposals.map((p) => p.id)).toEqual([proposal.id])
      expect(links?.interestProducts.map((p) => p.id)).toEqual([product.id])
      expect(links?.notes.total).toBe(5)
      expect(links?.notes.latest).toHaveLength(3)
      expect(
        links?.notes.latest.every((n) => /^Corpo \d$/.test(n.preview ?? '')),
      ).toBe(true)
      expect(links?.score).toEqual({ total: 15, events: 1 })
      expect(links?.campaigns).toHaveLength(3)
      expect(links?.campaigns.some((c) => c.converted)).toBe(true)
      expect(links?.campaigns.some((c) => !c.converted)).toBe(true)
      expect(links?.origin).toEqual({
        formName: 'Contato',
        adHeadline: 'Oferta',
        adSourceType: 'ad',
      })
    })
  })

  describe('setCompany()', () => {
    it('should link and unlink a company of the workspace', async () => {
      const { workspace, user } = await seedBase()
      const lead = await seedCrmLead(workspace.id, user.id)
      const company = await seedCrmCompany(workspace.id, user.id)

      expect(
        expectOk(
          await Repo.setCompany(lead.id, workspace.id, company.id, user.id),
        ),
      ).toEqual({ companyFound: true })
      expect(
        (await prisma.crmLead.findUniqueOrThrow({ where: { id: lead.id } }))
          .companyId,
      ).toBe(company.id)

      expect(
        expectOk(await Repo.setCompany(lead.id, workspace.id, null, user.id)),
      ).toEqual({ companyFound: true })
      expect(
        (await prisma.crmLead.findUniqueOrThrow({ where: { id: lead.id } }))
          .companyId,
      ).toBeNull()
    })

    it('should report an unknown, deleted or foreign company', async () => {
      const { workspace, user } = await seedBase()
      const other = await seedWorkspace()
      const lead = await seedCrmLead(workspace.id, user.id)
      const foreign = await seedCrmCompany(other.id, user.id)

      expect(
        expectOk(
          await Repo.setCompany(lead.id, workspace.id, foreign.id, user.id),
        ),
      ).toEqual({ companyFound: false })
      expect(
        expectOk(
          await Repo.setCompany(lead.id, workspace.id, 'missing', user.id),
        ),
      ).toEqual({ companyFound: false })
    })

    it('should return a db error for a missing lead', async () => {
      const { workspace, user } = await seedBase()
      expect(
        (await Repo.setCompany('missing', workspace.id, null, user.id)).ok,
      ).toBe(false)
    })
  })

  describe('setOpportunityLead()', () => {
    it('should link, guard on the current lead and unlink', async () => {
      const { workspace, user, pipeline, stage } = await seedBase()
      const lead = await seedCrmLead(workspace.id, user.id)
      const other = await seedCrmLead(workspace.id, user.id)
      const opportunity = await prisma.crmOpportunity.create({
        data: {
          name: 'Op',
          workspaceId: workspace.id,
          createdById: user.id,
          pipelineId: pipeline.id,
          stageId: stage.id,
        },
      })

      expect(
        expectOk(
          await Repo.setOpportunityLead(opportunity.id, workspace.id, lead.id),
        ),
      ).toEqual({ found: true })
      expect(
        expectOk(
          await Repo.setOpportunityLead(
            opportunity.id,
            workspace.id,
            null,
            other.id,
          ),
        ),
      ).toEqual({ found: false })
      expect(
        expectOk(
          await Repo.setOpportunityLead(
            opportunity.id,
            workspace.id,
            null,
            lead.id,
          ),
        ),
      ).toEqual({ found: true })
      expect(
        (
          await prisma.crmOpportunity.findUniqueOrThrow({
            where: { id: opportunity.id },
          })
        ).leadId,
      ).toBeNull()

      const foreign = await seedWorkspace()
      expect(
        expectOk(
          await Repo.setOpportunityLead(opportunity.id, foreign.id, lead.id),
        ),
      ).toEqual({ found: false })
    })
  })

  describe('options()', () => {
    it('should search companies by name ordered alphabetically', async () => {
      const { workspace, user } = await seedBase()
      await seedCrmCompany(workspace.id, user.id, { name: 'Beta' })
      await seedCrmCompany(workspace.id, user.id, { name: 'Acme' })
      await seedCrmCompany(workspace.id, user.id, { name: 'Acme Deleted' })
      await prisma.crmCompany.updateMany({
        where: { name: 'Acme Deleted' },
        data: { deletedAt: new Date() },
      })

      const all = expectOk(
        await Repo.options(workspace.id, 'company', undefined),
      )
      expect(all.map((o) => o.label)).toEqual(['Acme', 'Beta'])
      expect(all[0]?.hint).toBeNull()
      expect(
        expectOk(await Repo.options(workspace.id, 'company', 'BET')).map(
          (o) => o.label,
        ),
      ).toEqual(['Beta'])
    })

    it('should list opportunities hinting at the ones already linked', async () => {
      const { workspace, user, pipeline, stage } = await seedBase()
      const lead = await seedCrmLead(workspace.id, user.id)
      await prisma.crmOpportunity.create({
        data: {
          name: 'Livre',
          workspaceId: workspace.id,
          createdById: user.id,
          pipelineId: pipeline.id,
          stageId: stage.id,
        },
      })
      await prisma.crmOpportunity.create({
        data: {
          name: 'Ligada',
          workspaceId: workspace.id,
          createdById: user.id,
          pipelineId: pipeline.id,
          stageId: stage.id,
          leadId: lead.id,
        },
      })

      const all = expectOk(
        await Repo.options(workspace.id, 'opportunity', undefined),
      )
      const hints = new Map(all.map((o) => [o.label, o.hint]))
      expect(hints.get('Livre')).toBe(stage.name)
      expect(hints.get('Ligada')).toBe(`${stage.name} · já ligada a outro lead`)
      expect(
        expectOk(await Repo.options(workspace.id, 'opportunity', 'ligada')),
      ).toHaveLength(1)
    })
  })
})
