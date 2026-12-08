import { describe, expect, it, vi } from 'vitest'
import { seedSdContact } from '@/src/__tests__/factories/sd-contact.factory'
import { seedSdCustomer } from '@/src/__tests__/factories/sd-customer.factory'
import { seedSdTicket } from '@/src/__tests__/factories/sd-ticket.factory'
import { seedSdPhase } from '@/src/__tests__/factories/sd-ticket-context.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrossEngineWhatsappRepository } from '../cross-engine-whatsapp.repository'

let counter = 0

async function seedConnection(workspaceId: string, createdById: string) {
  counter += 1
  return prisma.whatsAppConnection.create({
    data: {
      workspaceId,
      provider: 'ZAPI',
      label: 'Suporte',
      phoneNumber: `55119999${String(counter).padStart(5, '0')}`,
      zapiInstanceId: `cross-engine-instance-${counter}`,
      encryptedZapiToken: 'enc:token',
      createdById,
    },
  })
}

async function seedBase() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  const connection = await seedConnection(workspace.id, user.id)
  return { workspace, user, connection }
}

describe('CrossEngineWhatsappRepository', () => {
  describe('findConnection()', () => {
    it('should find a connection of the workspace', async () => {
      const { workspace, connection } = await seedBase()

      const result = expectOk(
        await CrossEngineWhatsappRepository.findConnection(
          workspace.id,
          connection.id,
        ),
      )

      expect(result?.id).toBe(connection.id)
    })

    it('should return null for another workspace', async () => {
      const { connection } = await seedBase()
      const other = await seedWorkspace()

      const result = expectOk(
        await CrossEngineWhatsappRepository.findConnection(
          other.id,
          connection.id,
        ),
      )

      expect(result).toBeNull()
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.whatsAppConnection, 'findFirst').mockRejectedValueOnce(
        new Error('db down'),
      )

      expectErr(
        await CrossEngineWhatsappRepository.findConnection('w', 'c'),
        'DATABASE_ERROR',
      )
    })
  })

  describe('findTemplate()', () => {
    it('should find a template scoped to workspace and connection', async () => {
      const { workspace, user, connection } = await seedBase()
      const template = await prisma.whatsAppTemplate.create({
        data: {
          workspaceId: workspace.id,
          connectionId: connection.id,
          name: 'boas_vindas',
          language: 'pt_BR',
          category: 'UTILITY',
          components: [],
        },
      })
      const otherConnection = await seedConnection(workspace.id, user.id)

      const found = expectOk(
        await CrossEngineWhatsappRepository.findTemplate(
          workspace.id,
          connection.id,
          template.id,
        ),
      )
      const wrongConnection = expectOk(
        await CrossEngineWhatsappRepository.findTemplate(
          workspace.id,
          otherConnection.id,
          template.id,
        ),
      )

      expect(found?.id).toBe(template.id)
      expect(wrongConnection).toBeNull()
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.whatsAppTemplate, 'findFirst').mockRejectedValueOnce(
        new Error('db down'),
      )

      expectErr(
        await CrossEngineWhatsappRepository.findTemplate('w', 'c', 't'),
        'DATABASE_ERROR',
      )
    })
  })

  describe('lastInboundAt()', () => {
    async function seedMessage(
      workspaceId: string,
      conversationId: string,
      data: {
        direction: 'IN' | 'OUT'
        createdAt: Date
        deletedAt?: Date | null
      },
    ) {
      return prisma.whatsAppMessage.create({
        data: {
          workspaceId,
          conversationId,
          type: 'TEXT',
          text: 'oi',
          ...data,
        },
      })
    }

    it('should return the latest inbound, ignoring outbound and deleted messages', async () => {
      const { workspace, connection } = await seedBase()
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
      const latest = new Date('2026-10-05T10:00:00.000Z')
      await seedMessage(workspace.id, conversation.id, {
        direction: 'IN',
        createdAt: new Date('2026-10-01T10:00:00.000Z'),
      })
      await seedMessage(workspace.id, conversation.id, {
        direction: 'IN',
        createdAt: latest,
      })
      await seedMessage(workspace.id, conversation.id, {
        direction: 'OUT',
        createdAt: new Date('2026-10-06T10:00:00.000Z'),
      })
      await seedMessage(workspace.id, conversation.id, {
        direction: 'IN',
        createdAt: new Date('2026-10-07T10:00:00.000Z'),
        deletedAt: new Date(),
      })

      const result = expectOk(
        await CrossEngineWhatsappRepository.lastInboundAt(
          workspace.id,
          connection.id,
          '5511988887777',
        ),
      )

      expect(result).toEqual(latest)
    })

    it('should return null when the number never wrote', async () => {
      const { workspace, connection } = await seedBase()

      const result = expectOk(
        await CrossEngineWhatsappRepository.lastInboundAt(
          workspace.id,
          connection.id,
          '5500000000000',
        ),
      )

      expect(result).toBeNull()
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.whatsAppMessage, 'findFirst').mockRejectedValueOnce(
        new Error('db down'),
      )

      expectErr(
        await CrossEngineWhatsappRepository.lastInboundAt('w', 'c', '1'),
        'DATABASE_ERROR',
      )
    })
  })

  describe('ticketRecipient()', () => {
    async function seedTicketBase() {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const phase = await seedSdPhase(workspace.id)
      return { workspace, user, phase }
    }

    it('should prefer the contact and use its whatsapp over its phone', async () => {
      const { workspace, user, phase } = await seedTicketBase()
      const company = await seedSdCustomer(workspace.id, user.id, {
        name: 'Acme',
      })
      const contact = await seedSdContact(workspace.id, user.id, {
        name: 'Joana',
        phone: '1133334444',
        whatsapp: '5511955554444',
        email: 'joana@example.com',
      })
      const ticket = await seedSdTicket(workspace.id, phase.id, {
        contactId: contact.id,
        companyId: company.id,
      })

      const result = expectOk(
        await CrossEngineWhatsappRepository.ticketRecipient(
          workspace.id,
          ticket.id,
        ),
      )

      expect(result).toEqual({
        name: 'Joana',
        phone: '5511955554444',
        email: 'joana@example.com',
        company: 'Acme',
      })
    })

    it('should fall back to the phone when there is no whatsapp', async () => {
      const { workspace, user, phase } = await seedTicketBase()
      const contact = await seedSdContact(workspace.id, user.id, {
        name: 'Joana',
        phone: '1133334444',
      })
      const ticket = await seedSdTicket(workspace.id, phase.id, {
        contactId: contact.id,
      })

      const result = expectOk(
        await CrossEngineWhatsappRepository.ticketRecipient(
          workspace.id,
          ticket.id,
        ),
      )

      expect(result).toEqual({
        name: 'Joana',
        phone: '1133334444',
        email: null,
        company: null,
      })
    })

    it('should skip a contact without channels and use the customer', async () => {
      const { workspace, user, phase } = await seedTicketBase()
      const contact = await seedSdContact(workspace.id, user.id, {
        name: 'Sem canal',
      })
      const customer = await seedSdCustomer(workspace.id, user.id, {
        name: 'Cliente SA',
        email: 'contato@cliente.com',
      })
      const ticket = await seedSdTicket(workspace.id, phase.id, {
        contactId: contact.id,
        customerId: customer.id,
      })

      const result = expectOk(
        await CrossEngineWhatsappRepository.ticketRecipient(
          workspace.id,
          ticket.id,
        ),
      )

      expect(result).toEqual({
        name: 'Cliente SA',
        phone: null,
        email: 'contato@cliente.com',
        company: 'Cliente SA',
      })
    })

    it('should use the company when it is the only holder with a channel', async () => {
      const { workspace, user, phase } = await seedTicketBase()
      const company = await seedSdCustomer(workspace.id, user.id, {
        name: 'Empresa',
        whatsapp: '5511900001111',
      })
      const ticket = await seedSdTicket(workspace.id, phase.id, {
        companyId: company.id,
      })

      const result = expectOk(
        await CrossEngineWhatsappRepository.ticketRecipient(
          workspace.id,
          ticket.id,
        ),
      )

      expect(result?.phone).toBe('5511900001111')
      expect(result?.company).toBe('Empresa')
    })

    it('should return null when nobody on the ticket has a channel', async () => {
      const { workspace, phase } = await seedTicketBase()
      const ticket = await seedSdTicket(workspace.id, phase.id)

      const result = expectOk(
        await CrossEngineWhatsappRepository.ticketRecipient(
          workspace.id,
          ticket.id,
        ),
      )

      expect(result).toBeNull()
    })

    it('should return null for an unknown ticket or another workspace', async () => {
      const { workspace, phase } = await seedTicketBase()
      const other = await seedWorkspace()
      const ticket = await seedSdTicket(workspace.id, phase.id)

      const unknown = expectOk(
        await CrossEngineWhatsappRepository.ticketRecipient(
          workspace.id,
          'nope',
        ),
      )
      const foreign = expectOk(
        await CrossEngineWhatsappRepository.ticketRecipient(
          other.id,
          ticket.id,
        ),
      )

      expect(unknown).toBeNull()
      expect(foreign).toBeNull()
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.sdTicket, 'findFirst').mockRejectedValueOnce(
        new Error('db down'),
      )

      expectErr(
        await CrossEngineWhatsappRepository.ticketRecipient('w', 't'),
        'DATABASE_ERROR',
      )
    })
  })
})
