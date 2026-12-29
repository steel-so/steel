import { describe, expect, it } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { WhatsAppConversationEventRepository } from '../whatsapp-conversation-event.repository'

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
      zapiInstanceId: `event-instance-${counter}`,
      encryptedZapiToken: 'enc:token',
      createdById: user.id,
    },
  })
  const contact = await prisma.whatsAppContact.create({
    data: { workspaceId: workspace.id, waId: '5511988887777', name: 'Maria' },
  })
  const conversation = await prisma.whatsAppConversation.create({
    data: {
      workspaceId: workspace.id,
      connectionId: connection.id,
      contactId: contact.id,
    },
  })
  return { workspace, user, conversation }
}

describe('WhatsAppConversationEventRepository', () => {
  describe('listByConversation()', () => {
    it('should list events oldest first with the actor name, scoped to the workspace', async () => {
      const { workspace, user, conversation } = await seedConversation()
      const closed = await prisma.whatsAppConversationEvent.create({
        data: {
          workspaceId: workspace.id,
          conversationId: conversation.id,
          kind: 'CLOSED',
          source: 'INACTIVITY',
          createdAt: new Date('2026-01-01T10:00:00Z'),
        },
      })
      const reopened = await prisma.whatsAppConversationEvent.create({
        data: {
          workspaceId: workspace.id,
          conversationId: conversation.id,
          kind: 'REOPENED',
          source: 'AGENT',
          actorUserId: user.id,
          createdAt: new Date('2026-01-02T10:00:00Z'),
        },
      })

      const events = expectOk(
        await WhatsAppConversationEventRepository.listByConversation(
          conversation.id,
          workspace.id,
        ),
      )
      expect(events.map((e) => e.id)).toEqual([closed.id, reopened.id])
      expect(events[0].actorUser).toBeNull()
      expect(events[1].actorUser).toEqual({ id: user.id, name: user.name })

      const other = await seedWorkspace()
      expect(
        expectOk(
          await WhatsAppConversationEventRepository.listByConversation(
            conversation.id,
            other.id,
          ),
        ),
      ).toEqual([])
    })
  })
})

describe('WhatsAppConversationEventRepository.latestCloseSource()', () => {
  it('should return the source of the most recent close', async () => {
    const { workspace, conversation } = await seedConversation()
    await prisma.whatsAppConversationEvent.create({
      data: {
        workspaceId: workspace.id,
        conversationId: conversation.id,
        kind: 'CLOSED',
        source: 'AGENT',
        createdAt: new Date('2026-10-01T10:00:00.000Z'),
      },
    })
    await prisma.whatsAppConversationEvent.create({
      data: {
        workspaceId: workspace.id,
        conversationId: conversation.id,
        kind: 'CLOSED',
        source: 'INACTIVITY',
        createdAt: new Date('2026-10-02T10:00:00.000Z'),
      },
    })

    const source = expectOk(
      await WhatsAppConversationEventRepository.latestCloseSource(
        conversation.id,
      ),
    )

    expect(source).toBe('INACTIVITY')
  })
})
