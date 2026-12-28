import { describe, expect, it } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { WhatsAppAiCampaignRepository } from '../whatsapp-ai-campaign.repository'

let counter = 0
function suffix() {
  counter += 1
  return counter
}

async function seedFixtures() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  const connection = await prisma.whatsAppConnection.create({
    data: {
      workspaceId: workspace.id,
      provider: 'META',
      label: 'Principal',
      phoneNumber: `55119999${suffix()}`,
      createdById: user.id,
    },
  })
  const template = await prisma.whatsAppTemplate.create({
    data: {
      workspaceId: workspace.id,
      connectionId: connection.id,
      name: `cobranca-${suffix()}`,
      language: 'pt_BR',
      category: 'UTILITY',
      status: 'APPROVED',
      components: [{ type: 'BODY', text: 'Oi {{1}}' }],
    },
  })
  const campaign = expectOk(
    await WhatsAppAiCampaignRepository.create({
      workspaceId: workspace.id,
      name: 'Cobrança',
      connectionId: connection.id,
      templateId: template.id,
    }),
  )
  return { workspace, user, connection, template, campaign }
}

async function seedContact(workspaceId: string, optedOut = false) {
  return prisma.whatsAppContact.create({
    data: {
      workspaceId,
      waId: `551198888${String(suffix()).padStart(4, '0')}`,
      broadcastOptedOutAt: optedOut ? new Date() : null,
    },
  })
}

describe('WhatsAppAiCampaignRepository', () => {
  it('should create with the template and connection summaries and hide archived ones', async () => {
    const { workspace, campaign, template } = await seedFixtures()

    expect(campaign.template?.name).toBe(template.name)
    expect(campaign.connection?.provider).toBe('META')
    expect(campaign.status).toBe('DRAFT')

    await WhatsAppAiCampaignRepository.create({
      workspaceId: workspace.id,
      name: 'Antiga',
      status: 'ARCHIVED',
    })
    const listed = expectOk(
      await WhatsAppAiCampaignRepository.listByWorkspace(workspace.id),
    )
    expect(listed.map((c) => c.name)).toEqual(['Cobrança'])
  })

  it('should queue contacts once, skip opted-out ones and keep import values', async () => {
    const { workspace, campaign } = await seedFixtures()
    const active = await seedContact(workspace.id)
    await seedContact(workspace.id, true)

    const queueable = expectOk(
      await WhatsAppAiCampaignRepository.listQueueableContactIds(
        workspace.id,
        null,
        100,
      ),
    )
    expect(queueable).toEqual([active.id])

    expect(
      expectOk(
        await WhatsAppAiCampaignRepository.addRecipients(campaign.id, [
          { contactId: active.id, values: { valor: 'R$ 10' } },
        ]),
      ),
    ).toBe(1)
    expect(
      expectOk(
        await WhatsAppAiCampaignRepository.addRecipients(campaign.id, [
          { contactId: active.id },
        ]),
      ),
    ).toBe(0)

    const next = expectOk(
      await WhatsAppAiCampaignRepository.findNextPending(campaign.id),
    )
    expect(next?.contact.id).toBe(active.id)
    expect(next?.values).toEqual({ valor: 'R$ 10' })
  })

  it('should requeue processed contacts and keep their send on clear', async () => {
    const { workspace, campaign } = await seedFixtures()
    const sent = await seedContact(workspace.id)
    const fresh = await seedContact(workspace.id)
    await WhatsAppAiCampaignRepository.addRecipients(campaign.id, [
      { contactId: sent.id },
    ])
    await prisma.whatsAppAiCampaignRecipient.updateMany({
      where: { campaignId: campaign.id },
      data: { status: 'SENT', sentAt: new Date() },
    })

    expect(
      expectOk(
        await WhatsAppAiCampaignRepository.requeueRecipients(campaign.id, [
          { contactId: sent.id },
          { contactId: fresh.id },
        ]),
      ),
    ).toBe(1)
    expect(
      expectOk(await WhatsAppAiCampaignRepository.countPending(campaign.id)),
    ).toBe(1)

    expect(
      expectOk(
        await WhatsAppAiCampaignRepository.clearRecipients(campaign.id, false),
      ),
    ).toBe(0)
    const kept = await prisma.whatsAppAiCampaignRecipient.findMany({
      where: { campaignId: campaign.id },
    })
    expect(kept.map((row) => row.status)).toEqual(['SENT'])
  })

  it('should create the spreadsheet contacts and return the id of each phone', async () => {
    const { workspace } = await seedFixtures()
    const existing = await seedContact(workspace.id, true)

    const map = expectOk(
      await WhatsAppAiCampaignRepository.ensureContacts(workspace.id, [
        { waId: existing.waId, name: 'Ignorado' },
        { waId: '5511977776666', name: 'Nova' },
      ]),
    )

    expect(map.get(existing.waId)).toEqual({ id: existing.id, optedOut: true })
    const created = map.get('5511977776666')
    expect(created?.optedOut).toBe(false)
    const contact = await prisma.whatsAppContact.findUnique({
      where: { id: created?.id },
    })
    expect(contact?.name).toBe('Nova')
  })

  it('should save the sheet description on new and existing contacts, never clearing one', async () => {
    const { workspace } = await seedFixtures()
    const existing = await seedContact(workspace.id)
    await prisma.whatsAppContact.update({
      where: { id: existing.id },
      data: { description: 'Antiga' },
    })
    const kept = await seedContact(workspace.id)
    await prisma.whatsAppContact.update({
      where: { id: kept.id },
      data: { description: 'Manual' },
    })

    expectOk(
      await WhatsAppAiCampaignRepository.ensureContacts(workspace.id, [
        { waId: existing.waId, description: 'Banco Itaú' },
        { waId: kept.waId },
        { waId: '5511977776666', description: 'Banco Itaú' },
      ]),
    )

    const rows = await prisma.whatsAppContact.findMany({
      where: { workspaceId: workspace.id },
      orderBy: { waId: 'asc' },
    })
    const byWaId = Object.fromEntries(rows.map((r) => [r.waId, r.description]))
    expect(byWaId[existing.waId]).toBe('Banco Itaú')
    expect(byWaId[kept.waId]).toBe('Manual')
    expect(byWaId['5511977776666']).toBe('Banco Itaú')
  })

  it('should compute the funnel from the queue, the replies and the closed conversations', async () => {
    const { workspace, connection, campaign } = await seedFixtures()
    const [a, b, c] = await Promise.all([
      seedContact(workspace.id),
      seedContact(workspace.id),
      seedContact(workspace.id),
    ])
    const won = await prisma.whatsAppConversation.create({
      data: {
        workspaceId: workspace.id,
        connectionId: connection.id,
        contactId: a.id,
        aiCampaignId: campaign.id,
        status: 'CLOSED',
        closeOutcome: 'SUCCESS',
      },
    })
    await prisma.whatsAppConversation.create({
      data: {
        workspaceId: workspace.id,
        connectionId: connection.id,
        contactId: b.id,
        aiCampaignId: campaign.id,
        status: 'IN_PROGRESS',
      },
    })
    await WhatsAppAiCampaignRepository.addRecipients(campaign.id, [
      { contactId: a.id },
      { contactId: b.id },
      { contactId: c.id },
    ])
    await prisma.whatsAppAiCampaignRecipient.updateMany({
      where: { campaignId: campaign.id, contactId: a.id },
      data: { status: 'SENT', conversationId: won.id },
    })
    expect(
      expectOk(
        await WhatsAppAiCampaignRepository.markReplied(won.id, new Date()),
      ),
    ).toBe(1)

    const stats = expectOk(
      await WhatsAppAiCampaignRepository.statsFor([campaign.id]),
    ).get(campaign.id)

    expect(stats).toEqual({
      total: 3,
      pending: 2,
      sent: 1,
      failed: 0,
      skipped: 0,
      replied: 1,
      success: 1,
      failure: 0,
      closedWithoutOutcome: 0,
      open: 1,
    })
  })

  it('should stop a run only while its token is current', async () => {
    const { campaign } = await seedFixtures()
    await WhatsAppAiCampaignRepository.update(campaign.id, {
      status: 'RUNNING',
      runToken: 'current',
    })

    expect(
      expectOk(
        await WhatsAppAiCampaignRepository.stopRun(campaign.id, 'stale', {
          status: 'DONE',
        }),
      ),
    ).toBe(false)
    expect(
      expectOk(
        await WhatsAppAiCampaignRepository.stopRun(campaign.id, 'current', {
          status: 'DONE',
          finishedAt: new Date(),
        }),
      ),
    ).toBe(true)
    const stored = expectOk(
      await WhatsAppAiCampaignRepository.findByIdRaw(campaign.id),
    )
    expect(stored?.status).toBe('DONE')
    expect(stored?.runToken).toBeNull()
  })

  it('should page the recipients with their conversation and list action runs', async () => {
    const { workspace, connection, campaign } = await seedFixtures()
    const contacts = await Promise.all(
      [1, 2, 3].map(() => seedContact(workspace.id)),
    )
    const conversation = await prisma.whatsAppConversation.create({
      data: {
        workspaceId: workspace.id,
        connectionId: connection.id,
        contactId: contacts[0].id,
        status: 'CLOSED',
        closeOutcome: 'FAILURE',
      },
    })
    await WhatsAppAiCampaignRepository.addRecipients(
      campaign.id,
      contacts.map((contact) => ({ contactId: contact.id })),
    )
    await prisma.whatsAppAiCampaignRecipient.updateMany({
      where: { campaignId: campaign.id, contactId: contacts[0].id },
      data: { status: 'SENT', conversationId: conversation.id },
    })

    const page = expectOk(
      await WhatsAppAiCampaignRepository.listRecipients(campaign.id, {
        limit: 2,
      }),
    )
    expect(page).toHaveLength(2)
    expect(page[0].contact.createdAt).toBeInstanceOf(Date)
    expect(page[0].conversation).toEqual({
      status: 'CLOSED',
      closeOutcome: 'FAILURE',
    })
    const rest = expectOk(
      await WhatsAppAiCampaignRepository.listRecipients(campaign.id, {
        limit: 2,
        cursor: page[1].id,
      }),
    )
    expect(rest).toHaveLength(1)

    await WhatsAppAiCampaignRepository.createActionRun({
      workspaceId: workspace.id,
      campaignId: campaign.id,
      conversationId: conversation.id,
      contactId: contacts[0].id,
      actionId: 'a1',
      kind: 'CLOSE',
      label: 'Pago',
      reason: 'Confirmou o pagamento',
      status: 'SUCCESS',
    })
    const runs = expectOk(
      await WhatsAppAiCampaignRepository.listActionRuns(campaign.id, 10),
    )
    expect(runs).toHaveLength(1)
    expect(runs[0].contactName).toBe(contacts[0].waId)
  })
})

describe('WhatsAppAiCampaignRepository queue, report and action runs', () => {
  it('should find a campaign only inside its workspace', async () => {
    const { workspace, campaign } = await seedFixtures()
    const other = await seedWorkspace()

    const found = expectOk(
      await WhatsAppAiCampaignRepository.findById(campaign.id, workspace.id),
    )
    const foreign = expectOk(
      await WhatsAppAiCampaignRepository.findById(campaign.id, other.id),
    )

    expect(found?.template?.name).toBeDefined()
    expect(foreign).toBeNull()
  })

  it('should count pending recipients and list every queued contact', async () => {
    const { workspace, campaign } = await seedFixtures()
    const [a, b] = await Promise.all([
      seedContact(workspace.id),
      seedContact(workspace.id),
    ])
    await WhatsAppAiCampaignRepository.addRecipients(campaign.id, [
      { contactId: a.id },
      { contactId: b.id },
    ])
    await prisma.whatsAppAiCampaignRecipient.updateMany({
      where: { campaignId: campaign.id, contactId: b.id },
      data: { status: 'SENT' },
    })

    const pending = expectOk(
      await WhatsAppAiCampaignRepository.countPending(campaign.id),
    )
    const contactIds = expectOk(
      await WhatsAppAiCampaignRepository.listRecipientContactIds(campaign.id),
    )

    expect(pending).toBe(1)
    expect([...contactIds].sort()).toEqual([a.id, b.id].sort())
  })

  it('should clear only the pending queue, or everything with all', async () => {
    const { workspace, campaign } = await seedFixtures()
    const [a, b] = await Promise.all([
      seedContact(workspace.id),
      seedContact(workspace.id),
    ])
    await WhatsAppAiCampaignRepository.addRecipients(campaign.id, [
      { contactId: a.id },
      { contactId: b.id },
    ])
    await prisma.whatsAppAiCampaignRecipient.updateMany({
      where: { campaignId: campaign.id, contactId: b.id },
      data: { status: 'SENT' },
    })

    const pendingOnly = expectOk(
      await WhatsAppAiCampaignRepository.clearRecipients(campaign.id, false),
    )
    const everything = expectOk(
      await WhatsAppAiCampaignRepository.clearRecipients(campaign.id, true),
    )

    expect(pendingOnly).toBe(1)
    expect(everything).toBe(1)
  })

  it('should update a recipient', async () => {
    const { workspace, campaign } = await seedFixtures()
    const contact = await seedContact(workspace.id)
    await WhatsAppAiCampaignRepository.addRecipients(campaign.id, [
      { contactId: contact.id },
    ])
    const recipient = await prisma.whatsAppAiCampaignRecipient.findFirstOrThrow(
      {
        where: { campaignId: campaign.id },
      },
    )
    const sentAt = new Date('2026-10-05T10:00:00.000Z')

    const updated = expectOk(
      await WhatsAppAiCampaignRepository.updateRecipient(recipient.id, {
        status: 'SENT',
        sentAt,
      }),
    )

    expect(updated.status).toBe('SENT')
    expect(updated.sentAt).toEqual(sentAt)
  })

  it('should list recipients for the report with the campaign, contact and team names', async () => {
    const { workspace, connection, campaign } = await seedFixtures()
    const [withTeam, withoutConversation] = await Promise.all([
      seedContact(workspace.id),
      seedContact(workspace.id),
    ])
    const team = await prisma.whatsAppTeam.create({
      data: { workspaceId: workspace.id, name: 'Cobrança' },
    })
    const conversation = await prisma.whatsAppConversation.create({
      data: {
        workspaceId: workspace.id,
        connectionId: connection.id,
        contactId: withTeam.id,
        aiCampaignId: campaign.id,
        teamId: team.id,
      },
    })
    await WhatsAppAiCampaignRepository.addRecipients(campaign.id, [
      { contactId: withTeam.id },
      { contactId: withoutConversation.id },
    ])
    await prisma.whatsAppAiCampaignRecipient.updateMany({
      where: { campaignId: campaign.id, contactId: withTeam.id },
      data: { status: 'SENT', conversationId: conversation.id },
    })

    const rows = expectOk(
      await WhatsAppAiCampaignRepository.listRecipientsForReport(workspace.id),
    )

    expect(rows).toHaveLength(2)
    const teamRow = rows.find((r) => r.contactId === withTeam.id)
    const plainRow = rows.find((r) => r.contactId === withoutConversation.id)
    expect(teamRow).toMatchObject({
      campaignName: 'Cobrança',
      status: 'SENT',
      teamName: 'Cobrança',
    })
    expect(plainRow?.teamName).toBeNull()
  })

  it('should return an empty report for a workspace without campaigns', async () => {
    const workspace = await seedWorkspace()

    expect(
      expectOk(
        await WhatsAppAiCampaignRepository.listRecipientsForReport(
          workspace.id,
        ),
      ),
    ).toEqual([])
  })

  it('should update and find an action run', async () => {
    const { workspace, campaign } = await seedFixtures()
    const run = expectOk(
      await WhatsAppAiCampaignRepository.createActionRun({
        workspaceId: workspace.id,
        campaignId: campaign.id,
        actionId: 'action-1',
        kind: 'TRANSFER',
        label: 'Transferir',
        status: 'SUCCESS',
      }),
    )

    const updated = expectOk(
      await WhatsAppAiCampaignRepository.updateActionRun(run.id, {
        status: 'FAILED',
        error: 'sem equipe',
      }),
    )
    const found = expectOk(
      await WhatsAppAiCampaignRepository.findActionRun(run.id),
    )
    const missing = expectOk(
      await WhatsAppAiCampaignRepository.findActionRun('nope'),
    )

    expect(updated.status).toBe('FAILED')
    expect(found?.error).toBe('sem equipe')
    expect(missing).toBeNull()
  })
})
