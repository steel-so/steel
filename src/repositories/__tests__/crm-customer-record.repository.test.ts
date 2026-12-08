import { describe, expect, it } from 'vitest'
import { seedCrmCompany } from '@/src/__tests__/factories/crm-company.factory'
import { seedCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { seedCrmNote } from '@/src/__tests__/factories/crm-note.factory'
import { seedCrmPerson } from '@/src/__tests__/factories/crm-person.factory'
import {
  seedCrmPipeline,
  seedCrmPipelineStage,
} from '@/src/__tests__/factories/crm-pipeline.factory'
import { seedCrmTask } from '@/src/__tests__/factories/crm-task.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmCustomerRecordRepository as Repo } from '../crm-customer-record.repository'

async function seedBase() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  return { workspace, user }
}

function contractInput(
  workspaceId: string,
  customerId: string,
  name = 'Plano',
) {
  return {
    workspaceId,
    customerId,
    name,
    value: 100,
    billingType: 'MONTHLY' as const,
    startDate: new Date('2026-01-01T00:00:00.000Z'),
  }
}

describe('CrmCustomerRecordRepository', () => {
  describe('create() / findById()', () => {
    it('should create a customer for a person and find it with the source lead', async () => {
      const { workspace, user } = await seedBase()
      const person = await seedCrmPerson(workspace.id, user.id)
      const lead = await seedCrmLead(workspace.id, user.id)

      const created = expectOk(
        await Repo.create({
          workspaceId: workspace.id,
          personId: person.id,
          sourceLeadId: lead.id,
          createdById: user.id,
        }),
      )
      expect(created.person?.id).toBe(person.id)
      expect(created.status).toBe('ACTIVE')

      const found = expectOk(await Repo.findById(created.id, workspace.id))
      expect(found.sourceLead?.id).toBe(lead.id)
    })

    it('should return CRM_CUSTOMER_CONFLICT for a duplicated person', async () => {
      const { workspace, user } = await seedBase()
      const person = await seedCrmPerson(workspace.id, user.id)
      expectOk(
        await Repo.create({ workspaceId: workspace.id, personId: person.id }),
      )
      expectErr(
        await Repo.create({ workspaceId: workspace.id, personId: person.id }),
        'CRM_CUSTOMER_CONFLICT',
      )
    })

    it('should return CRM_CUSTOMER_NOT_FOUND for another workspace', async () => {
      const { workspace, user } = await seedBase()
      const other = await seedWorkspace()
      const person = await seedCrmPerson(workspace.id, user.id)
      const created = expectOk(
        await Repo.create({ workspaceId: workspace.id, personId: person.id }),
      )
      expectErr(
        await Repo.findById(created.id, other.id),
        'CRM_CUSTOMER_NOT_FOUND',
      )
    })
  })

  describe('list()', () => {
    it('should filter by status, owner, search term and product', async () => {
      const { workspace, user } = await seedBase()
      const owner = await seedUser()
      const ana = await seedCrmPerson(workspace.id, user.id, {
        name: 'Ana Souza',
        emails: ['ana@example.com'],
      })
      const bia = await seedCrmPerson(workspace.id, user.id, { name: 'Bia' })
      const company = await seedCrmCompany(workspace.id, user.id, {
        name: 'Acme Corp',
      })
      const product = await prisma.crmProduct.create({
        data: { workspaceId: workspace.id, name: 'Prod', createdById: user.id },
      })
      const a = expectOk(
        await Repo.create({
          workspaceId: workspace.id,
          personId: ana.id,
          accountOwnerId: owner.id,
        }),
      )
      const b = expectOk(
        await Repo.create({ workspaceId: workspace.id, personId: bia.id }),
      )
      const c = expectOk(
        await Repo.create({ workspaceId: workspace.id, companyId: company.id }),
      )
      expectOk(
        await Repo.setStatus(b.id, {
          status: 'INACTIVE',
          statusReason: 'churn',
          statusAuto: true,
        }),
      )
      expectOk(
        await Repo.createContract({
          ...contractInput(workspace.id, c.id, 'Plano Ouro'),
          productId: product.id,
        }),
      )

      const ids = async (filters: Parameters<typeof Repo.list>[1]) =>
        expectOk(await Repo.list(workspace.id, filters))
          .map((r) => r.id)
          .sort()

      expect(await ids({})).toEqual([a.id, b.id, c.id].sort())
      expect(await ids({ status: 'INACTIVE' })).toEqual([b.id])
      expect(await ids({ ownerId: owner.id })).toEqual([a.id])
      expect(await ids({ productId: product.id })).toEqual([c.id])
      expect(await ids({ q: 'ana souza' })).toEqual([a.id])
      expect(await ids({ q: 'ANA@example.com' })).toEqual([a.id])
      expect(await ids({ q: 'acme' })).toEqual([c.id])
      expect(await ids({ q: 'ouro' })).toEqual([c.id])
      expect(await ids({ q: '   ' })).toHaveLength(3)
      expect(await ids({ q: 'nada' })).toEqual([])
    })
  })

  describe('counts()', () => {
    it('should count active and inactive customers', async () => {
      const { workspace, user } = await seedBase()
      expect(expectOk(await Repo.counts(workspace.id))).toEqual({
        active: 0,
        inactive: 0,
      })
      const p1 = await seedCrmPerson(workspace.id, user.id)
      const p2 = await seedCrmPerson(workspace.id, user.id)
      const p3 = await seedCrmPerson(workspace.id, user.id)
      expectOk(
        await Repo.create({ workspaceId: workspace.id, personId: p1.id }),
      )
      const second = expectOk(
        await Repo.create({ workspaceId: workspace.id, personId: p2.id }),
      )
      expectOk(
        await Repo.create({ workspaceId: workspace.id, personId: p3.id }),
      )
      expectOk(
        await Repo.setStatus(second.id, {
          status: 'INACTIVE',
          statusReason: null,
          statusAuto: false,
        }),
      )
      expect(expectOk(await Repo.counts(workspace.id))).toEqual({
        active: 2,
        inactive: 1,
      })
    })
  })

  describe('findExisting() / findBySourceLead()', () => {
    it('should find by person or company and return null without keys', async () => {
      const { workspace, user } = await seedBase()
      const person = await seedCrmPerson(workspace.id, user.id)
      const company = await seedCrmCompany(workspace.id, user.id)
      const byPerson = expectOk(
        await Repo.create({ workspaceId: workspace.id, personId: person.id }),
      )
      const byCompany = expectOk(
        await Repo.create({ workspaceId: workspace.id, companyId: company.id }),
      )

      expect(
        expectOk(await Repo.findExisting(workspace.id, { personId: person.id }))
          ?.id,
      ).toBe(byPerson.id)
      expect(
        expectOk(
          await Repo.findExisting(workspace.id, { companyId: company.id }),
        )?.id,
      ).toBe(byCompany.id)
      expect(expectOk(await Repo.findExisting(workspace.id, {}))).toBeNull()
      expect(
        expectOk(
          await Repo.findExisting(workspace.id, {
            personId: null,
            companyId: null,
          }),
        ),
      ).toBeNull()
    })

    it('should find the customer of a lead', async () => {
      const { workspace, user } = await seedBase()
      const person = await seedCrmPerson(workspace.id, user.id)
      const lead = await seedCrmLead(workspace.id, user.id)
      const other = await seedCrmLead(workspace.id, user.id)
      const customer = expectOk(
        await Repo.create({
          workspaceId: workspace.id,
          personId: person.id,
          sourceLeadId: lead.id,
        }),
      )
      expect(
        expectOk(await Repo.findBySourceLead(workspace.id, lead.id)),
      ).toEqual({ id: customer.id, status: 'ACTIVE' })
      expect(
        expectOk(await Repo.findBySourceLead(workspace.id, other.id)),
      ).toBeNull()
    })
  })

  describe('update() / setStatus() / touch() / remove()', () => {
    it('should update, change status, touch and delete a customer', async () => {
      const { workspace, user } = await seedBase()
      const person = await seedCrmPerson(workspace.id, user.id)
      const customer = expectOk(
        await Repo.create({ workspaceId: workspace.id, personId: person.id }),
      )

      const owner = await seedUser()
      const updated = expectOk(
        await Repo.update(customer.id, { accountOwnerId: owner.id }),
      )
      expect(updated.accountOwner?.id).toBe(owner.id)

      const inactive = expectOk(
        await Repo.setStatus(customer.id, {
          status: 'INACTIVE',
          statusReason: 'sem uso',
          statusAuto: true,
        }),
      )
      expect(inactive).toMatchObject({
        status: 'INACTIVE',
        statusReason: 'sem uso',
        statusAuto: true,
      })

      const before = (
        await prisma.crmCustomer.findUniqueOrThrow({
          where: { id: customer.id },
        })
      ).lastActivityAt
      await new Promise((resolve) => setTimeout(resolve, 5))
      expectOk(await Repo.touch(customer.id))
      const after = (
        await prisma.crmCustomer.findUniqueOrThrow({
          where: { id: customer.id },
        })
      ).lastActivityAt
      expect(after.getTime()).toBeGreaterThan(before.getTime())

      expectOk(await Repo.remove(customer.id))
      expect(
        await prisma.crmCustomer.count({ where: { id: customer.id } }),
      ).toBe(0)
    })

    it('should return db errors for a missing id', async () => {
      expect((await Repo.update('missing', { statusReason: 'x' })).ok).toBe(
        false,
      )
      expect(
        (
          await Repo.setStatus('missing', {
            status: 'ACTIVE',
            statusReason: null,
            statusAuto: false,
          })
        ).ok,
      ).toBe(false)
      expect((await Repo.touch('missing')).ok).toBe(false)
      expect((await Repo.remove('missing')).ok).toBe(false)
    })
  })

  describe('contracts', () => {
    it('should create, find, list, update and remove a contract', async () => {
      const { workspace, user } = await seedBase()
      const person = await seedCrmPerson(workspace.id, user.id)
      const customer = expectOk(
        await Repo.create({ workspaceId: workspace.id, personId: person.id }),
      )
      const first = expectOk(
        await Repo.createContract(
          contractInput(workspace.id, customer.id, 'A'),
        ),
      )
      const second = expectOk(
        await Repo.createContract({
          ...contractInput(workspace.id, customer.id, 'B'),
          status: 'ACTIVE',
          autoRenew: true,
        }),
      )

      expect(
        expectOk(await Repo.findContract(first.id, customer.id, workspace.id))
          .id,
      ).toBe(first.id)
      expect(
        expectOk(await Repo.listContracts(customer.id, workspace.id)).map(
          (c) => c.id,
        ),
      ).toEqual([first.id, second.id])

      const updated = expectOk(
        await Repo.updateContract(first.id, { status: 'CANCELED' }),
      )
      expect(updated.status).toBe('CANCELED')

      expectOk(await Repo.removeContract(first.id))
      expectErr(
        await Repo.findContract(first.id, customer.id, workspace.id),
        'CRM_CUSTOMER_CONTRACT_NOT_FOUND',
      )
      expect((await Repo.updateContract('missing', { name: 'x' })).ok).toBe(
        false,
      )
      expect((await Repo.removeContract('missing')).ok).toBe(false)
    })

    it('should create contracts from line items idempotently', async () => {
      const { workspace, user } = await seedBase()
      const person = await seedCrmPerson(workspace.id, user.id)
      const customer = expectOk(
        await Repo.create({ workspaceId: workspace.id, personId: person.id }),
      )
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
      const rows = [
        {
          workspaceId: workspace.id,
          customerId: customer.id,
          opportunityId: opportunity.id,
          lineItemId: 'line-1',
          productId: null,
          name: 'Item',
          value: 10,
          billingType: 'ONE_TIME' as const,
          startDate: new Date('2026-01-01T00:00:00.000Z'),
          endDate: null,
          renewalDate: null,
          autoRenew: false,
        },
      ]

      expect(expectOk(await Repo.createContractsFromLineItems([]))).toBe(0)
      expect(expectOk(await Repo.createContractsFromLineItems(rows))).toBe(1)
      expect(expectOk(await Repo.createContractsFromLineItems(rows))).toBe(0)
    })

    it('should return CRM_CUSTOMER_CONTRACT_NOT_FOUND across customers', async () => {
      const { workspace, user } = await seedBase()
      const p1 = await seedCrmPerson(workspace.id, user.id)
      const p2 = await seedCrmPerson(workspace.id, user.id)
      const c1 = expectOk(
        await Repo.create({ workspaceId: workspace.id, personId: p1.id }),
      )
      const c2 = expectOk(
        await Repo.create({ workspaceId: workspace.id, personId: p2.id }),
      )
      const contract = expectOk(
        await Repo.createContract(contractInput(workspace.id, c1.id)),
      )
      expectErr(
        await Repo.findContract(contract.id, c2.id, workspace.id),
        'CRM_CUSTOMER_CONTRACT_NOT_FOUND',
      )
    })
  })

  describe('listOpportunityLineItems()', () => {
    it('should return the line items of a deal, or null when it is not found', async () => {
      const { workspace, user } = await seedBase()
      const pipeline = await seedCrmPipeline(workspace.id, user.id)
      const stage = await seedCrmPipelineStage(pipeline.id)
      const wonAt = new Date('2026-02-01T00:00:00.000Z')
      const opportunity = await prisma.crmOpportunity.create({
        data: {
          name: 'Op',
          workspaceId: workspace.id,
          createdById: user.id,
          pipelineId: pipeline.id,
          stageId: stage.id,
          wonAt,
        },
      })
      await prisma.crmOpportunityLineItem.create({
        data: {
          opportunityId: opportunity.id,
          name: 'B',
          total: 20,
          position: 1,
        },
      })
      await prisma.crmOpportunityLineItem.create({
        data: {
          opportunityId: opportunity.id,
          name: 'A',
          total: 10,
          position: 0,
        },
      })

      const result = expectOk(
        await Repo.listOpportunityLineItems(workspace.id, opportunity.id),
      )
      expect(result?.wonAt).toEqual(wonAt)
      expect(result?.items.map((i) => [i.name, i.total])).toEqual([
        ['A', 10],
        ['B', 20],
      ])

      const other = await seedWorkspace()
      expect(
        expectOk(await Repo.listOpportunityLineItems(other.id, opportunity.id)),
      ).toBeNull()
    })
  })

  describe('listForInactivityScan()', () => {
    it('should list customers with numeric contract values', async () => {
      const { workspace, user } = await seedBase()
      const person = await seedCrmPerson(workspace.id, user.id)
      const customer = expectOk(
        await Repo.create({ workspaceId: workspace.id, personId: person.id }),
      )
      expectOk(
        await Repo.createContract(contractInput(workspace.id, customer.id)),
      )

      const rows = expectOk(await Repo.listForInactivityScan(workspace.id))
      expect(rows).toHaveLength(1)
      expect(rows[0]?.contracts[0]?.value).toBe(100)
      const other = await seedWorkspace()
      expect(expectOk(await Repo.listForInactivityScan(other.id))).toEqual([])
    })
  })

  describe('latestActivity()', () => {
    it('should keep the most recent activity per person and company', async () => {
      const { workspace, user } = await seedBase()
      const person = await seedCrmPerson(workspace.id, user.id)
      const company = await seedCrmCompany(workspace.id, user.id)
      const pipeline = await seedCrmPipeline(workspace.id, user.id)
      const stage = await seedCrmPipelineStage(pipeline.id)
      const old = new Date('2026-01-01T00:00:00.000Z')
      const recent = new Date('2026-06-01T00:00:00.000Z')

      const note = await seedCrmNote(workspace.id, user.id, {
        personId: person.id,
      })
      await prisma.crmNote.update({
        where: { id: note.id },
        data: { createdAt: old },
      })
      const task = await seedCrmTask(workspace.id, user.id, {
        personId: person.id,
      })
      await prisma.crmTask.update({
        where: { id: task.id },
        data: { createdAt: recent },
      })
      await seedCrmNote(workspace.id, user.id, { companyId: company.id })
      await seedCrmTask(workspace.id, user.id, { companyId: company.id })
      await prisma.crmEmailMessage.create({
        data: {
          workspaceId: workspace.id,
          createdById: user.id,
          direction: 'OUTBOUND',
          fromEmail: 'a@example.com',
          personId: person.id,
          sentAt: old,
          createdAt: new Date('2026-03-01T00:00:00.000Z'),
        },
      })
      const wonCompany = new Date('2030-01-01T00:00:00.000Z')
      await prisma.crmOpportunity.create({
        data: {
          name: 'Won',
          workspaceId: workspace.id,
          createdById: user.id,
          pipelineId: pipeline.id,
          stageId: stage.id,
          companyId: company.id,
          wonAt: wonCompany,
        },
      })
      const wonContact = new Date('2031-01-01T00:00:00.000Z')
      await prisma.crmOpportunity.create({
        data: {
          name: 'Won2',
          workspaceId: workspace.id,
          createdById: user.id,
          pipelineId: pipeline.id,
          stageId: stage.id,
          pointOfContactId: person.id,
          wonAt: wonContact,
        },
      })

      const { byPerson, byCompany } = expectOk(
        await Repo.latestActivity(workspace.id, {
          personIds: [person.id],
          companyIds: [company.id],
        }),
      )
      expect(byPerson.get(person.id)).toEqual(wonContact)
      expect(byCompany.get(company.id)).toEqual(wonCompany)
    })

    it('should keep the older value when a newer one was already seen', async () => {
      const { workspace, user } = await seedBase()
      const person = await seedCrmPerson(workspace.id, user.id)
      const recent = new Date('2026-06-01T00:00:00.000Z')
      const task = await seedCrmTask(workspace.id, user.id, {
        personId: person.id,
      })
      await prisma.crmTask.update({
        where: { id: task.id },
        data: { createdAt: recent },
      })
      const note = await seedCrmNote(workspace.id, user.id, {
        personId: person.id,
      })
      await prisma.crmNote.update({
        where: { id: note.id },
        data: { createdAt: new Date('2026-01-01T00:00:00.000Z') },
      })

      const { byPerson, byCompany } = expectOk(
        await Repo.latestActivity(workspace.id, {
          personIds: [person.id],
          companyIds: [],
        }),
      )
      expect(byPerson.get(person.id)).toEqual(recent)
      expect(byCompany.size).toBe(0)
    })
  })
})
