import { describe, expect, it } from 'vitest'
import { sampleDocumentContent } from '@/src/__tests__/factories/document-backend.factory'
import {
  authenticatedOwner,
  createAuthenticatedUser,
  getJson,
  patchJson,
  postJson,
  putJson,
} from '@/src/__tests__/helpers/e2e'

type Owner = Awaited<ReturnType<typeof authenticatedOwner>>

async function leadInOpportunity(owner: Owner, name = 'Jane Doe') {
  const { user, workspace } = owner
  const root = `/api/workspaces/${workspace.id}/crm/leads`
  const created = await (
    await postJson(
      root,
      { name, emails: ['jane@acme.com'], source: 'Indicação' },
      user.cookie,
    )
  ).json()
  const leadId = created.data.id as string
  await postJson(
    `${root}/${leadId}/contact-attempts`,
    { contactedWith: name, channel: 'WHATSAPP', outcome: 'ATTEMPTED' },
    user.cookie,
  )
  await postJson(
    `${root}/${leadId}/contact-attempts`,
    { contactedWith: name, channel: 'WHATSAPP', outcome: 'REACHED' },
    user.cookie,
  )
  await putJson(
    `${root}/${leadId}/qualification`,
    { decisionMakerName: 'Carlos', decisionMakerRole: 'CTO' },
    user.cookie,
  )
  return { leadId, root }
}

async function registerMeeting(owner: Owner, root: string, leadId: string) {
  const res = await postJson(
    `${root}/${leadId}/meetings`,
    {
      scheduledAt: new Date().toISOString(),
      format: 'ONLINE',
      interestDetails: 'Quer automatizar o funil',
      identifiedNeed: 'Falta de visibilidade',
    },
    owner.user.cookie,
  )
  expect(res.status).toBe(201)
  return (await res.json()).data.meeting.id as string
}

describe('lead funnel triggers: contact attempts keep the lead consistent', () => {
  it('advances the stage through one manual stage event', async () => {
    const owner = await authenticatedOwner()
    const { user, workspace } = owner
    const root = `/api/workspaces/${workspace.id}/crm/leads`
    const created = await (
      await postJson(
        root,
        { name: 'Ana', emails: ['ana@acme.com'], source: 'Indicação' },
        user.cookie,
      )
    ).json()

    const attempt = await postJson(
      `${root}/${created.data.id}/contact-attempts`,
      { contactedWith: 'Ana', channel: 'PHONE', outcome: 'ATTEMPTED' },
      user.cookie,
    )
    expect(attempt.status).toBe(201)
    expect((await attempt.json()).data.lead.stage).toBe('IN_SERVICE')

    const lead = await (
      await getJson(`${root}/${created.data.id}`, user.cookie)
    ).json()
    expect(lead.data.stage).toBe('IN_SERVICE')

    const events = (
      await (
        await getJson(`${root}/${created.data.id}/stage-events`, user.cookie)
      ).json()
    ).data as { toStage: string; mode: string }[]
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ toStage: 'IN_SERVICE', mode: 'MANUAL' })
  })
})

describe('PATCH /api/workspaces/[id]/crm/leads/[leadId]/meetings/[meetingId]', () => {
  it('completes a meeting, keeps the date on a repeat and lists it', async () => {
    const owner = await authenticatedOwner()
    const { leadId, root } = await leadInOpportunity(owner)
    const meetingId = await registerMeeting(owner, root, leadId)

    const listed = await (
      await getJson(`${root}/${leadId}/meetings`, owner.user.cookie)
    ).json()
    expect(listed.data[0].completedAt).toBeNull()

    const done = await patchJson(
      `${root}/${leadId}/meetings/${meetingId}`,
      { completedAt: '2026-12-10T12:00:00.000Z' },
      owner.user.cookie,
    )
    expect(done.status).toBe(200)
    const doneBody = await done.json()
    expect(doneBody.data.id).toBe(meetingId)
    expect(doneBody.data.completedAt).toBe('2026-12-10T12:00:00.000Z')

    const again = await patchJson(
      `${root}/${leadId}/meetings/${meetingId}`,
      { completedAt: '2026-12-11T12:00:00.000Z' },
      owner.user.cookie,
    )
    expect(again.status).toBe(200)
    expect((await again.json()).data.completedAt).toBe(
      '2026-12-10T12:00:00.000Z',
    )

    const after = await (
      await getJson(`${root}/${leadId}/meetings`, owner.user.cookie)
    ).json()
    expect(after.data).toHaveLength(1)
    expect(after.data[0].completedAt).toBe('2026-12-10T12:00:00.000Z')

    const lead = await (
      await getJson(`${root}/${leadId}`, owner.user.cookie)
    ).json()
    expect(lead.data.stage).toBe('DEMO_DONE')
  })

  it('completes with an empty body, stamping the current time', async () => {
    const owner = await authenticatedOwner()
    const { leadId, root } = await leadInOpportunity(owner)
    const meetingId = await registerMeeting(owner, root, leadId)

    const done = await patchJson(
      `${root}/${leadId}/meetings/${meetingId}`,
      {},
      owner.user.cookie,
    )
    expect(done.status).toBe(200)
    expect((await done.json()).data.completedAt).toEqual(expect.any(String))
  })

  it('answers 404 for a meeting that is not of the lead', async () => {
    const owner = await authenticatedOwner()
    const { leadId, root } = await leadInOpportunity(owner)

    const res = await patchJson(
      `${root}/${leadId}/meetings/unknown-meeting`,
      {},
      owner.user.cookie,
    )
    expect(res.status).toBe(404)
  })

  it('answers 403 to someone outside the workspace', async () => {
    const owner = await authenticatedOwner()
    const { leadId, root } = await leadInOpportunity(owner)
    const meetingId = await registerMeeting(owner, root, leadId)
    const stranger = await createAuthenticatedUser()

    const res = await patchJson(
      `${root}/${leadId}/meetings/${meetingId}`,
      {},
      stranger.cookie,
    )
    expect(res.status).toBe(403)
  })

  it('answers 422 for an invalid date', async () => {
    const owner = await authenticatedOwner()
    const { leadId, root } = await leadInOpportunity(owner)
    const meetingId = await registerMeeting(owner, root, leadId)

    const res = await patchJson(
      `${root}/${leadId}/meetings/${meetingId}`,
      { completedAt: 'not-a-date' },
      owner.user.cookie,
    )
    expect(res.status).toBe(422)
  })
})

describe('lead close keeps working with the funnel triggers', () => {
  it('closes a lead as lost and keeps the reason on the lead', async () => {
    const owner = await authenticatedOwner()
    const { user, workspace } = owner
    const root = `/api/workspaces/${workspace.id}/crm/leads`
    const created = await (
      await postJson(
        root,
        { name: 'Bia', emails: ['bia@acme.com'], source: 'Indicação' },
        user.cookie,
      )
    ).json()

    const closed = await postJson(
      `${root}/${created.data.id}/close-lost`,
      { lossReason: 'NO_BUDGET' },
      user.cookie,
    )
    expect(closed.status).toBe(201)

    const lead = await (
      await getJson(`${root}/${created.data.id}`, user.cookie)
    ).json()
    expect(lead.data.stage).toBe('LOST')
    expect(lead.data.closeResult).toBe('LOST')
    expect(lead.data.lossReason).toBe('NO_BUDGET')
    expect(lead.data.lostReason).toBe('Falta de orçamento')
  })
})

describe('proposal of a lead through the public link', () => {
  async function proposalLink(owner: Owner, leadId: string) {
    const { user, workspace } = owner
    const docs = `/api/workspaces/${workspace.id}/crm/documents`
    await registerMeeting(
      owner,
      `/api/workspaces/${workspace.id}/crm/leads`,
      leadId,
    )
    const created = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/proposal`,
      { name: 'Proposta Jane' },
      user.cookie,
    )
    expect(created.status).toBe(201)
    const doc = (await created.json()).data.proposal
    await putJson(
      `${docs}/${doc.id}/content`,
      { content: sampleDocumentContent({ fields: true, pricing: true }) },
      user.cookie,
    )
    const sent = await postJson(
      `${docs}/${doc.id}/send`,
      { recipients: [{ name: 'Maria', channel: 'LINK' }] },
      user.cookie,
    )
    expect(sent.status).toBe(200)
    const body = (await sent.json()).data
    return {
      docs,
      documentId: doc.id as string,
      token: (body.recipients[0].url as string).split('/d/')[1],
      versionId: body.currentVersion.id as string,
      status: body.status as string,
    }
  }

  it('moves SENT -> VIEWED -> ACCEPTED and leaves the lead intact', async () => {
    const owner = await authenticatedOwner()
    const { leadId, root } = await leadInOpportunity(owner)
    const link = await proposalLink(owner, leadId)
    expect(link.status).toBe('SENT')

    const read = await getJson(`/api/documents/${link.token}`)
    expect(read.status).toBe(200)

    const accepted = await postJson(`/api/documents/${link.token}/accept`, {
      name: 'Maria',
      agreed: true,
      fields: { 'field-name': 'Maria' },
      versionId: link.versionId,
    })
    expect(accepted.status).toBe(200)

    const doc = await (
      await getJson(`${link.docs}/${link.documentId}`, owner.user.cookie)
    ).json()
    expect(doc.data.status).toBe('ACCEPTED')

    const byLead = await (
      await getJson(`${link.docs}?leadId=${leadId}`, owner.user.cookie)
    ).json()
    expect(JSON.stringify(byLead.data)).toContain(link.documentId)

    const lead = await (
      await getJson(`${root}/${leadId}`, owner.user.cookie)
    ).json()
    expect(lead.data.id).toBe(leadId)
    expect(lead.data.stage).toBe('PROPOSAL_SENT')
  })

  it('records a decline and answers a second answer with a conflict', async () => {
    const owner = await authenticatedOwner()
    const { leadId } = await leadInOpportunity(owner)
    const link = await proposalLink(owner, leadId)

    const declined = await postJson(`/api/documents/${link.token}/decline`, {
      reason: 'Preço alto',
      versionId: link.versionId,
    })
    expect(declined.status).toBe(200)

    const doc = await (
      await getJson(`${link.docs}/${link.documentId}`, owner.user.cookie)
    ).json()
    expect(doc.data.status).toBe('DECLINED')

    const again = await postJson(`/api/documents/${link.token}/accept`, {
      name: 'Maria',
      agreed: true,
      fields: { 'field-name': 'Maria' },
      versionId: link.versionId,
    })
    expect(again.status).toBeGreaterThanOrEqual(400)
  })
})

describe('opportunity moved to a WON or LOST stage', () => {
  async function pipelineWithOutcomes(owner: Owner) {
    const { user, workspace } = owner
    const base = `/api/workspaces/${workspace.id}/crm`
    const pipeline = (
      await (
        await postJson(`${base}/pipelines`, { name: 'Vendas' }, user.cookie)
      ).json()
    ).data
    const stage = async (name: string, category: 'OPEN' | 'WON' | 'LOST') =>
      (
        await (
          await postJson(
            `${base}/pipelines/${pipeline.id}/stages`,
            { name, category },
            user.cookie,
          )
        ).json()
      ).data.id as string
    return {
      base,
      pipelineId: pipeline.id as string,
      open: await stage('Novo', 'OPEN'),
      won: await stage('Ganho', 'WON'),
      lost: await stage('Perdido', 'LOST'),
    }
  }

  async function dealLinkedToLead(owner: Owner, leadId: string) {
    const funnel = await pipelineWithOutcomes(owner)
    const created = await postJson(
      `${funnel.base}/opportunities`,
      {
        name: 'Negócio Jane',
        pipelineId: funnel.pipelineId,
        stageId: funnel.open,
      },
      owner.user.cookie,
    )
    expect(created.status).toBe(201)
    const opportunityId = (await created.json()).data.id as string
    const linked = await patchJson(
      `${funnel.base}/leads/${leadId}/links`,
      { addOpportunityId: opportunityId },
      owner.user.cookie,
    )
    expect(linked.status).toBe(200)
    return { ...funnel, opportunityId }
  }

  it('stamps wonAt and keeps the opportunity linked to the lead', async () => {
    const owner = await authenticatedOwner()
    const { leadId } = await leadInOpportunity(owner)
    const deal = await dealLinkedToLead(owner, leadId)

    const moved = await patchJson(
      `${deal.base}/opportunities/${deal.opportunityId}`,
      { stageId: deal.won },
      owner.user.cookie,
    )
    expect(moved.status).toBe(200)
    const body = await moved.json()
    expect(body.data.stageId).toBe(deal.won)
    expect(body.data.wonAt).toEqual(expect.any(String))

    const links = await (
      await getJson(`${deal.base}/leads/${leadId}/links`, owner.user.cookie)
    ).json()
    expect(links.data.opportunities.map((o: { id: string }) => o.id)).toContain(
      deal.opportunityId,
    )
  })

  it('moves to a LOST stage without stamping wonAt', async () => {
    const owner = await authenticatedOwner()
    const { leadId } = await leadInOpportunity(owner)
    const deal = await dealLinkedToLead(owner, leadId)

    const moved = await patchJson(
      `${deal.base}/opportunities/${deal.opportunityId}`,
      { stageId: deal.lost, lossReason: 'PRICE' },
      owner.user.cookie,
    )
    expect(moved.status).toBe(200)
    const body = await moved.json()
    expect(body.data.stageId).toBe(deal.lost)
    expect(body.data.wonAt).toBeNull()
  })

  it('still moves a deal that has no lead', async () => {
    const owner = await authenticatedOwner()
    const funnel = await pipelineWithOutcomes(owner)
    const created = await (
      await postJson(
        `${funnel.base}/opportunities`,
        {
          name: 'Sem lead',
          pipelineId: funnel.pipelineId,
          stageId: funnel.open,
        },
        owner.user.cookie,
      )
    ).json()

    const moved = await patchJson(
      `${funnel.base}/opportunities/${created.data.id}`,
      { stageId: funnel.won },
      owner.user.cookie,
    )
    expect(moved.status).toBe(200)
    expect((await moved.json()).data.wonAt).toEqual(expect.any(String))
  })
})
