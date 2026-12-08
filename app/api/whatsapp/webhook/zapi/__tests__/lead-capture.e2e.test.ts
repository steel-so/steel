import { createId } from '@paralleldrive/cuid2'
import { describe, expect, it } from 'vitest'
import {
  authenticatedOwner,
  defaultHeaders,
  getJson,
  patchJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'
import { prisma } from '@/src/lib/prisma'

async function lineWithCapture(captureLeads: boolean) {
  const { user, workspace } = await authenticatedOwner()
  const instanceId = `inst-${createId()}`
  const connection = await prisma.whatsAppConnection.create({
    data: {
      workspaceId: workspace.id,
      provider: 'ZAPI',
      label: 'Comercial',
      phoneNumber: '5581900000000',
      status: 'CONNECTED',
      zapiInstanceId: instanceId,
      createdById: user.id,
      captureLeads,
    },
  })
  return { user, workspace, connection, instanceId }
}

function inbound(
  line: { instanceId: string; connection: { webhookSecret: string } },
  payload: { phone: string; name?: string; text?: string },
) {
  return fetch(
    `${BASE_URL}/api/whatsapp/webhook/zapi?secret=${line.connection.webhookSecret}`,
    {
      method: 'POST',
      headers: defaultHeaders,
      body: JSON.stringify({
        instanceId: line.instanceId,
        type: 'ReceivedCallback',
        phone: payload.phone,
        senderName: payload.name ?? 'Cliente',
        messageId: `msg-${createId()}`,
        fromMe: false,
        isGroup: false,
        text: { message: payload.text ?? 'Olá, quero saber mais' },
      }),
    },
  )
}

async function leadsOf(workspaceId: string, cookie: string) {
  const res = await getJson(`/api/workspaces/${workspaceId}/crm/leads`, cookie)
  return (await res.json()).data as {
    name: string
    phones: string[]
    source: string
    channel: string
    stage: string
  }[]
}

/** Lead capture runs after the webhook answers, so give it a moment. */
async function waitForLeads(
  workspaceId: string,
  cookie: string,
  count: number,
) {
  const deadline = Date.now() + 10_000
  let leads = await leadsOf(workspaceId, cookie)
  while (leads.length < count && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250))
    leads = await leadsOf(workspaceId, cookie)
  }
  return leads
}

describe('WhatsApp lead capture', () => {
  it('should turn a new contact into a WhatsApp lead when the line captures leads', async () => {
    const line = await lineWithCapture(true)

    const res = await inbound(line, {
      phone: '5581988887777',
      name: 'Maria Souza',
    })
    expect(res.status).toBe(200)

    const leads = await waitForLeads(line.workspace.id, line.user.cookie, 1)
    expect(leads).toHaveLength(1)
    expect(leads[0]).toMatchObject({
      name: 'Maria Souza',
      phones: ['5581988887777'],
      source: 'WhatsApp',
      channel: 'WhatsApp',
      stage: 'RECEIVED',
    })
  })

  it('should not create a second lead when the same contact writes again', async () => {
    const line = await lineWithCapture(true)

    await inbound(line, { phone: '5581988887777', name: 'Maria Souza' })
    await waitForLeads(line.workspace.id, line.user.cookie, 1)
    await inbound(line, { phone: '5581988887777', name: 'Maria Souza' })
    await inbound(line, { phone: '5581988887777', text: 'Ainda aí?' })
    await new Promise((resolve) => setTimeout(resolve, 1_500))

    expect(await leadsOf(line.workspace.id, line.user.cookie)).toHaveLength(1)
  })

  it('should match an existing lead that has the same phone', async () => {
    const line = await lineWithCapture(true)
    await postJson(
      `/api/workspaces/${line.workspace.id}/crm/leads`,
      { name: 'Maria', phones: ['81 98888-7777'], source: 'Indicação' },
      line.user.cookie,
    )

    await inbound(line, { phone: '5581988887777', name: 'Maria Souza' })
    await new Promise((resolve) => setTimeout(resolve, 1_500))

    const leads = await leadsOf(line.workspace.id, line.user.cookie)
    expect(leads).toHaveLength(1)
    expect(leads[0].source).toBe('Indicação')
  })

  it('should create nothing while capture is off', async () => {
    const line = await lineWithCapture(false)

    const res = await inbound(line, { phone: '5581988887777' })
    expect(res.status).toBe(200)
    await new Promise((resolve) => setTimeout(resolve, 1_500))

    expect(await leadsOf(line.workspace.id, line.user.cookie)).toHaveLength(0)
  })

  it('should start capturing once an admin switches the line on', async () => {
    const line = await lineWithCapture(false)

    const toggled = await patchJson(
      `/api/workspaces/${line.workspace.id}/whatsapp/connections/${line.connection.id}`,
      { captureLeads: true },
      line.user.cookie,
    )
    expect(toggled.status).toBe(200)
    expect((await toggled.json()).data.captureLeads).toBe(true)

    await inbound(line, { phone: '5581977776666', name: 'João' })

    const leads = await waitForLeads(line.workspace.id, line.user.cookie, 1)
    expect(leads).toHaveLength(1)
    expect(leads[0].name).toBe('João')
  })

  it('should capture only on the line that has it on', async () => {
    const on = await lineWithCapture(true)
    const off = await prisma.whatsAppConnection.create({
      data: {
        workspaceId: on.workspace.id,
        provider: 'ZAPI',
        label: 'Suporte',
        phoneNumber: '5581911111111',
        status: 'CONNECTED',
        zapiInstanceId: `inst-${createId()}`,
        createdById: on.user.id,
        captureLeads: false,
      },
    })

    await inbound(
      { instanceId: off.zapiInstanceId ?? '', connection: off },
      { phone: '5581955554444', name: 'Pelo suporte' },
    )
    await inbound(on, { phone: '5581966665555', name: 'Pelo comercial' })

    const leads = await waitForLeads(on.workspace.id, on.user.cookie, 1)
    await new Promise((resolve) => setTimeout(resolve, 1_500))
    const final = await leadsOf(on.workspace.id, on.user.cookie)
    expect(leads.map((lead) => lead.name)).toEqual(['Pelo comercial'])
    expect(final).toHaveLength(1)
  })
})
