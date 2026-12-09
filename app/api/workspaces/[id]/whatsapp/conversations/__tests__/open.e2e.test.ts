import { describe, expect, it } from 'vitest'
import {
  authenticatedOwner,
  createAuthenticatedUser,
  getJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'
import { prisma } from '@/src/lib/prisma'

let counter = 0
function suffix() {
  counter += 1
  return `${Date.now()}${counter}`.slice(-9)
}

async function seedConnection(workspaceId: string, userId: string) {
  return prisma.whatsAppConnection.create({
    data: {
      workspaceId,
      provider: 'META',
      status: 'CONNECTED',
      label: `Linha ${suffix()}`,
      phoneNumber: `5511${suffix()}`,
      metaPhoneNumberId: `pn-${suffix()}`,
      createdById: userId,
    },
  })
}

const openPath = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/whatsapp/conversations/open`

describe('POST /api/workspaces/[id]/whatsapp/conversations/open', () => {
  it('should return 401 without a session', async () => {
    const res = await fetch(`${BASE_URL}${openPath('some-id')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '11988887777' }),
    })
    expect(res.status).toBe(401)
  })

  it('should return 403 when the user is not a workspace member', async () => {
    const { workspace } = await authenticatedOwner()
    const stranger = await createAuthenticatedUser()
    const res = await postJson(
      openPath(workspace.id),
      { phone: '11988887777' },
      stranger.cookie,
    )
    expect(res.status).toBe(403)
  })

  it('should return 422 for a missing phone', async () => {
    const { user, workspace } = await authenticatedOwner()
    const res = await postJson(openPath(workspace.id), {}, user.cookie)
    expect(res.status).toBe(422)
  })

  it('should return 422 for a number that cannot be a WhatsApp phone', async () => {
    const { user, workspace } = await authenticatedOwner()
    await seedConnection(workspace.id, user.id)
    const res = await postJson(
      openPath(workspace.id),
      { phone: '1234' },
      user.cookie,
    )
    expect(res.status).toBe(422)
  })

  it('should return 404 when the workspace has no WhatsApp connection', async () => {
    const { user, workspace } = await authenticatedOwner()
    const res = await postJson(
      openPath(workspace.id),
      { phone: '11988887777', name: 'Ana' },
      user.cookie,
    )
    expect(res.status).toBe(404)
    expect((await res.json()).error.code).toBe('WHATSAPP_CONNECTION_NOT_FOUND')
  })

  it('should create the contact and the conversation, then reuse them', async () => {
    const { user, workspace } = await authenticatedOwner()
    const connection = await seedConnection(workspace.id, user.id)

    const first = await postJson(
      openPath(workspace.id),
      { phone: '(11) 98888-7777', name: 'Ana' },
      user.cookie,
    )
    expect(first.status).toBe(200)
    const created = (await first.json()).data
    expect(created).toMatchObject({
      connectionId: connection.id,
      phone: '5511988887777',
      optedOut: false,
    })

    const second = await postJson(
      openPath(workspace.id),
      { phone: '11988887777' },
      user.cookie,
    )
    expect(second.status).toBe(200)
    const reused = (await second.json()).data
    expect(reused.conversationId).toBe(created.conversationId)
    expect(reused.contactId).toBe(created.contactId)

    const conversations = await prisma.whatsAppConversation.count({
      where: { workspaceId: workspace.id },
    })
    expect(conversations).toBe(1)
  })

  it('should use the connection picked in the chooser and refuse a foreign one', async () => {
    const { user, workspace } = await authenticatedOwner()
    await seedConnection(workspace.id, user.id)
    const picked = await seedConnection(workspace.id, user.id)

    const ok = await postJson(
      openPath(workspace.id),
      { phone: '11988887777', connectionId: picked.id },
      user.cookie,
    )
    expect(ok.status).toBe(200)
    expect((await ok.json()).data.connectionId).toBe(picked.id)

    const other = await authenticatedOwner()
    const foreign = await seedConnection(other.workspace.id, other.user.id)
    const refused = await postJson(
      openPath(workspace.id),
      { phone: '11977776666', connectionId: foreign.id },
      user.cookie,
    )
    expect(refused.status).toBe(404)
  })

  it('should refuse a chat with a contact blocked on the number, but not a call', async () => {
    const { user, workspace } = await authenticatedOwner()
    const connection = await seedConnection(workspace.id, user.id)
    const contact = await prisma.whatsAppContact.create({
      data: { workspaceId: workspace.id, waId: '5511988887777', name: 'Ana' },
    })
    await prisma.whatsAppContactBlock.create({
      data: {
        workspaceId: workspace.id,
        connectionId: connection.id,
        contactId: contact.id,
        waId: contact.waId,
        providerStatus: 'FAILED',
        blockedById: user.id,
      },
    })

    const chat = await postJson(
      openPath(workspace.id),
      { phone: '11988887777' },
      user.cookie,
    )
    expect(chat.status).toBe(409)
    expect((await chat.json()).error.code).toBe('WHATSAPP_CONTACT_BLOCKED')
    expect(
      await prisma.whatsAppConversation.count({
        where: { workspaceId: workspace.id },
      }),
    ).toBe(0)

    const call = await postJson(
      openPath(workspace.id),
      { phone: '11988887777', intent: 'call' },
      user.cookie,
    )
    expect(call.status).toBe(200)
  })

  it('should report a broadcast opt-out and still open the conversation', async () => {
    const { user, workspace } = await authenticatedOwner()
    await seedConnection(workspace.id, user.id)
    await prisma.whatsAppContact.create({
      data: {
        workspaceId: workspace.id,
        waId: '5511988887777',
        broadcastOptedOutAt: new Date(),
      },
    })
    const res = await postJson(
      openPath(workspace.id),
      { phone: '11988887777' },
      user.cookie,
    )
    expect(res.status).toBe(200)
    expect((await res.json()).data.optedOut).toBe(true)
  })
})

describe('lead buttons: POST /api/workspaces/[id]/crm/leads/[leadId]/whatsapp', () => {
  async function seedLead(workspaceId: string, cookie: string) {
    const res = await postJson(
      `/api/workspaces/${workspaceId}/crm/leads`,
      { name: 'Jane Doe', phones: ['+5511988887777'], source: 'Google Ads' },
      cookie,
    )
    expect(res.status).toBe(201)
    return (await res.json()).data.id as string
  }

  it('should open the chat and put it on the lead activities', async () => {
    const { user, workspace } = await authenticatedOwner()
    await seedConnection(workspace.id, user.id)
    const leadId = await seedLead(workspace.id, user.cookie)

    const res = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/whatsapp`,
      {},
      user.cookie,
    )
    expect(res.status).toBe(200)
    const opened = (await res.json()).data

    const attempts = await getJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/contact-attempts`,
      user.cookie,
    )
    expect(attempts.status).toBe(200)
    expect((await attempts.json()).data).toEqual([
      expect.objectContaining({
        channel: 'WHATSAPP',
        outcome: 'ATTEMPTED',
        contactedWith: '+5511988887777',
        note: `Conversa aberta ${opened.conversationId}`,
      }),
    ])
  })

  it('should not add another attempt when the same open chat is clicked again', async () => {
    const { user, workspace } = await authenticatedOwner()
    await seedConnection(workspace.id, user.id)
    const leadId = await seedLead(workspace.id, user.cookie)
    const url = `/api/workspaces/${workspace.id}/crm/leads/${leadId}/whatsapp`

    expect((await postJson(url, {}, user.cookie)).status).toBe(200)
    expect((await postJson(url, {}, user.cookie)).status).toBe(200)

    expect(
      await prisma.crmLeadContactAttempt.count({ where: { leadId } }),
    ).toBe(1)
  })

  it('should log a call press as a phone attempt', async () => {
    const { user, workspace } = await authenticatedOwner()
    await seedConnection(workspace.id, user.id)
    const leadId = await seedLead(workspace.id, user.cookie)

    const res = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/whatsapp`,
      { intent: 'call' },
      user.cookie,
    )
    expect(res.status).toBe(200)

    const attempts = await getJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/contact-attempts`,
      user.cookie,
    )
    expect((await attempts.json()).data).toEqual([
      expect.objectContaining({ channel: 'PHONE' }),
    ])
  })

  it('should record the refusal as an attempt when the chat is blocked', async () => {
    const { user, workspace } = await authenticatedOwner()
    const connection = await seedConnection(workspace.id, user.id)
    const leadId = await seedLead(workspace.id, user.cookie)
    await prisma.whatsAppContactBlock.create({
      data: {
        workspaceId: workspace.id,
        connectionId: connection.id,
        waId: '5511988887777',
        providerStatus: 'FAILED',
        blockedById: user.id,
      },
    })

    const res = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/whatsapp`,
      {},
      user.cookie,
    )
    expect(res.status).toBe(409)
    const attempts = await prisma.crmLeadContactAttempt.findMany({
      where: { leadId },
    })
    expect(attempts).toHaveLength(1)
    expect(attempts[0].note).toMatch(/^Bloqueada: /)
  })
})
