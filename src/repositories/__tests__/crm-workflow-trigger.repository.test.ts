import { describe, expect, it } from 'vitest'
import { seedCrmCompany } from '@/src/__tests__/factories/crm-company.factory'
import { seedCrmPerson } from '@/src/__tests__/factories/crm-person.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmWorkflowTriggerRepository as Repo } from '../crm-workflow-trigger.repository'

async function seedBase() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  return { workspace, user }
}

const T0 = new Date('2026-05-01T00:00:00.000Z')
const at = (hours: number) => new Date(T0.getTime() + hours * 3_600_000)

describe('CrmWorkflowTriggerRepository', () => {
  describe('claim() / listClaimed() / release()', () => {
    it('should claim an event only once per workflow', async () => {
      const { workspace } = await seedBase()
      const input = {
        workflowId: 'wf-1',
        workspaceId: workspace.id,
        dedupeKey: 'lead:1',
      }
      expect(expectOk(await Repo.claim(input))).toBe(true)
      expect(expectOk(await Repo.claim(input))).toBe(false)
      expect(expectOk(await Repo.claim({ ...input, workflowId: 'wf-2' }))).toBe(
        true,
      )
    })

    it('should list which events were already claimed', async () => {
      const { workspace } = await seedBase()
      await Repo.claim({
        workflowId: 'wf-1',
        workspaceId: workspace.id,
        dedupeKey: 'a',
      })
      expect(expectOk(await Repo.listClaimed('wf-1', []))).toEqual(new Set())
      expect(expectOk(await Repo.listClaimed('wf-1', ['a', 'b']))).toEqual(
        new Set(['a']),
      )
      expect(expectOk(await Repo.listClaimed('wf-2', ['a']))).toEqual(new Set())
    })

    it('should give a claim back so it can be claimed again', async () => {
      const { workspace } = await seedBase()
      const input = {
        workflowId: 'wf-1',
        workspaceId: workspace.id,
        dedupeKey: 'a',
      }
      await Repo.claim(input)
      await Repo.release('wf-1', 'a')
      expect(expectOk(await Repo.claim(input))).toBe(true)
    })
  })

  describe('pruneDeliveries()', () => {
    it('should delete only deliveries older than the cutoff', async () => {
      const { workspace } = await seedBase()
      await prisma.crmWorkflowTriggerDelivery.createMany({
        data: [
          {
            workflowId: 'wf-1',
            workspaceId: workspace.id,
            dedupeKey: 'old',
            createdAt: new Date('2020-01-01T00:00:00.000Z'),
          },
          { workflowId: 'wf-1', workspaceId: workspace.id, dedupeKey: 'new' },
        ],
      })
      expect(
        expectOk(
          await Repo.pruneDeliveries(new Date('2021-01-01T00:00:00.000Z')),
        ),
      ).toBe(1)
      expect(
        await prisma.crmWorkflowTriggerDelivery.count({
          where: { workspaceId: workspace.id },
        }),
      ).toBe(1)
    })
  })

  describe('listUnansweredWhatsApp()', () => {
    it('should return the last outbound message nobody answered, inside the window', async () => {
      const { workspace, user } = await seedBase()
      const person = await seedCrmPerson(workspace.id, user.id)
      const connection = await prisma.whatsAppConnection.create({
        data: {
          workspaceId: workspace.id,
          provider: 'ZAPI',
          label: 'Linha',
          phoneNumber: '5511999990000',
          createdById: user.id,
        },
      })
      const makeConversation = async (waId: string, crmPersonId?: string) => {
        const contact = await prisma.whatsAppContact.create({
          data: { workspaceId: workspace.id, waId, crmPersonId },
        })
        return prisma.whatsAppConversation.create({
          data: {
            workspaceId: workspace.id,
            connectionId: connection.id,
            contactId: contact.id,
          },
        })
      }
      const message = (
        conversationId: string,
        direction: 'IN' | 'OUT',
        createdAt: Date,
        status: 'SENT' | 'FAILED' | 'PENDING' = 'SENT',
      ) =>
        prisma.whatsAppMessage.create({
          data: {
            workspaceId: workspace.id,
            conversationId,
            direction,
            type: 'TEXT',
            text: 'oi',
            status,
            createdAt,
          },
        })

      const unanswered = await makeConversation('5511111', person.id)
      const target = await message(unanswered.id, 'OUT', at(2))
      const answered = await makeConversation('5522222')
      await message(answered.id, 'OUT', at(2))
      await message(answered.id, 'IN', at(3))
      const followedUp = await makeConversation('5533333')
      await message(followedUp.id, 'OUT', at(2))
      const followUp = await message(followedUp.id, 'OUT', at(3))
      const afterFailed = await makeConversation('5544444')
      const failedTarget = await message(afterFailed.id, 'OUT', at(2))
      await message(afterFailed.id, 'OUT', at(3), 'FAILED')
      const tooOld = await makeConversation('5555555')
      await message(tooOld.id, 'OUT', at(-5))
      const notSent = await makeConversation('5566666')
      await message(notSent.id, 'OUT', at(2), 'PENDING')

      const rows = expectOk(
        await Repo.listUnansweredWhatsApp({
          workspaceId: workspace.id,
          sentAfter: at(0),
          sentBefore: at(10),
          limit: 10,
        }),
      )
      expect(rows.map((r) => r.id)).toEqual([
        target.id,
        failedTarget.id,
        followUp.id,
      ])
      expect(rows[0]).toMatchObject({
        workspaceId: workspace.id,
        conversationId: unanswered.id,
        waId: '5511111',
        personId: person.id,
      })
      expect(rows[1]?.personId).toBeNull()

      const limited = expectOk(
        await Repo.listUnansweredWhatsApp({
          workspaceId: workspace.id,
          sentAfter: at(0),
          sentBefore: at(10),
          limit: 1,
        }),
      )
      expect(limited).toHaveLength(1)
    })
  })

  describe('listUnansweredEmail()', () => {
    it('should return the last outbound e-mail per person with no later message', async () => {
      const { workspace, user } = await seedBase()
      const waiting = await seedCrmPerson(workspace.id, user.id)
      const replied = await seedCrmPerson(workspace.id, user.id)
      const email = (
        personId: string | null,
        direction: 'INBOUND' | 'OUTBOUND',
        sentAt: Date,
        subject: string | null = null,
      ) =>
        prisma.crmEmailMessage.create({
          data: {
            workspaceId: workspace.id,
            createdById: user.id,
            direction,
            fromEmail: 'a@example.com',
            personId,
            sentAt,
            subject,
          },
        })

      const first = await email(waiting.id, 'OUTBOUND', at(1), 'Primeiro')
      const last = await email(waiting.id, 'OUTBOUND', at(2), 'Segundo')
      await email(replied.id, 'OUTBOUND', at(1))
      await email(replied.id, 'INBOUND', at(2))
      await email(null, 'OUTBOUND', at(2))
      await email(waiting.id, 'OUTBOUND', at(-9))
      void first

      const rows = expectOk(
        await Repo.listUnansweredEmail({
          workspaceId: workspace.id,
          sentAfter: at(0),
          sentBefore: at(10),
          limit: 10,
        }),
      )
      expect(rows).toEqual([
        {
          id: last.id,
          workspaceId: workspace.id,
          personId: waiting.id,
          sentAt: at(2),
          subject: 'Segundo',
        },
      ])
    })
  })

  describe('listExpiringContracts()', () => {
    it('should list active contracts ending in the window with customer links', async () => {
      const { workspace, user } = await seedBase()
      const person = await seedCrmPerson(workspace.id, user.id)
      const company = await seedCrmCompany(workspace.id, user.id)
      const personCustomer = await prisma.crmCustomer.create({
        data: { workspaceId: workspace.id, personId: person.id },
      })
      const companyCustomer = await prisma.crmCustomer.create({
        data: { workspaceId: workspace.id, companyId: company.id },
      })
      const contract = (
        customerId: string,
        name: string,
        endDate: Date | null,
        status: 'ACTIVE' | 'CANCELED' = 'ACTIVE',
      ) =>
        prisma.crmCustomerContract.create({
          data: {
            workspaceId: workspace.id,
            customerId,
            name,
            value: 250,
            startDate: at(-1000),
            endDate,
            status,
            autoRenew: true,
          },
        })

      const soon = await contract(personCustomer.id, 'Soon', at(24))
      const later = await contract(companyCustomer.id, 'Later', at(48))
      await contract(personCustomer.id, 'Canceled', at(24), 'CANCELED')
      await contract(personCustomer.id, 'No end', null)
      await contract(personCustomer.id, 'Out of range', at(500))

      const rows = expectOk(
        await Repo.listExpiringContracts(workspace.id, at(0), at(100), 10),
      )
      expect(rows.map((r) => r.id)).toEqual([soon.id, later.id])
      expect(rows[0]).toMatchObject({
        name: 'Soon',
        value: 250,
        autoRenew: true,
        personId: person.id,
        companyId: null,
        sourceLeadId: null,
      })
      expect(rows[1]?.companyId).toBe(company.id)

      expect(
        expectOk(
          await Repo.listExpiringContracts(workspace.id, at(0), at(100), 1),
        ),
      ).toHaveLength(1)
    })
  })
})
