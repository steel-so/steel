import { describe, expect, it } from 'vitest'
import {
  authenticatedOwner,
  createAuthenticatedUser,
  defaultHeaders,
  deleteJson,
  getJson,
  patchJson,
  postJson,
  putJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'

describe('GET /api/workspaces/[id]/crm/leads', () => {
  it('should return 401 via middleware when unauthenticated', async () => {
    const res = await fetch(`${BASE_URL}/api/workspaces/some-id/crm/leads`, {
      headers: defaultHeaders,
    })
    expect(res.status).toBe(401)
  })

  it('should return 403 when user is not a workspace member', async () => {
    const { workspace } = await authenticatedOwner()
    const stranger = await createAuthenticatedUser()

    const res = await getJson(
      `/api/workspaces/${workspace.id}/crm/leads`,
      stranger.cookie,
    )
    expect(res.status).toBe(403)
  })
})

describe('POST /api/workspaces/[id]/crm/leads', () => {
  it('should create a lead scored by active scoring rules', async () => {
    const { user, workspace } = await authenticatedOwner()
    await postJson(
      `/api/workspaces/${workspace.id}/crm/lead-scoring-rules`,
      { field: 'email', operator: 'is_not_empty', points: 15 },
      user.cookie,
    )

    const res = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads`,
      { name: 'Jane Doe', emails: ['jane@acme.com'], source: 'Google Ads' },
      user.cookie,
    )

    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.data.score).toBe(15)
  })

  it('should route a lead to the owner of the first matching rule', async () => {
    const { user, workspace } = await authenticatedOwner()
    await postJson(
      `/api/workspaces/${workspace.id}/crm/lead-routing-rules`,
      {
        field: 'source',
        operator: 'equals',
        value: 'Google Ads',
        ownerId: user.id,
      },
      user.cookie,
    )

    const res = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads`,
      { name: 'Jane Doe', emails: ['jane@acme.com'], source: 'Google Ads' },
      user.cookie,
    )

    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.data.ownerId).toBe(user.id)
  })
})

describe('PATCH & DELETE /api/workspaces/[id]/crm/leads/[leadId]', () => {
  it('should update a lead', async () => {
    const { user, workspace } = await authenticatedOwner()
    const created = await (
      await postJson(
        `/api/workspaces/${workspace.id}/crm/leads`,
        { name: 'Jane', emails: ['jane@acme.com'], source: 'Google Ads' },
        user.cookie,
      )
    ).json()

    const updated = await patchJson(
      `/api/workspaces/${workspace.id}/crm/leads/${created.data.id}`,
      { jobTitle: 'CTO' },
      user.cookie,
    )
    expect(updated.status).toBe(200)
    const updatedBody = await updated.json()
    expect(updatedBody.data.jobTitle).toBe('CTO')
    expect(updatedBody.data.stage).toBe('RECEIVED')
  })

  it('should soft delete a lead', async () => {
    const { user, workspace } = await authenticatedOwner()
    const created = await (
      await postJson(
        `/api/workspaces/${workspace.id}/crm/leads`,
        { name: 'Jane', emails: ['jane@acme.com'], source: 'Google Ads' },
        user.cookie,
      )
    ).json()

    const deleted = await deleteJson(
      `/api/workspaces/${workspace.id}/crm/leads/${created.data.id}`,
      user.cookie,
    )
    expect(deleted.status).toBe(200)
  })
})

describe('POST /api/workspaces/[id]/crm/leads/[leadId]/convert (legacy)', () => {
  it('should return 409 for a lead that was not closed as won', async () => {
    const { user, workspace } = await authenticatedOwner()
    const lead = await (
      await postJson(
        `/api/workspaces/${workspace.id}/crm/leads`,
        { name: 'Jane Doe', emails: ['jane@acme.com'], source: 'Google Ads' },
        user.cookie,
      )
    ).json()

    const res = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${lead.data.id}/convert`,
      {},
      user.cookie,
    )
    expect(res.status).toBe(409)
    const body = await res.json()
    expect(body.error.code).toBe('CRM_LEAD_STAGE_TRANSITION_INVALID')
  })
})

describe('CRM lead intake dedupe', () => {
  it('should return 409 CRM_LEAD_DUPLICATE for an open lead with the same e-mail', async () => {
    const { user, workspace } = await authenticatedOwner()
    await postJson(
      `/api/workspaces/${workspace.id}/crm/leads`,
      { name: 'Jane Doe', emails: ['jane@acme.com'], source: 'Google Ads' },
      user.cookie,
    )

    const res = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads`,
      {
        name: 'Jane D.',
        emails: ['JANE@acme.com'],
        source: 'Formulário do site',
      },
      user.cookie,
    )
    expect(res.status).toBe(409)
    const body = await res.json()
    expect(body.error.code).toBe('CRM_LEAD_DUPLICATE')
  })
})

describe('CRM lead sales funnel', () => {
  it('should walk RECEIVED -> WON through the stage actions', async () => {
    const { user, workspace } = await authenticatedOwner()
    const created = await (
      await postJson(
        `/api/workspaces/${workspace.id}/crm/leads`,
        { name: 'Jane Doe', emails: ['jane@acme.com'], source: 'Google Ads' },
        user.cookie,
      )
    ).json()
    const leadId = created.data.id
    expect(created.data.stage).toBe('RECEIVED')

    // 01 -> 02: primeira tentativa de contato
    const attempt = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/contact-attempts`,
      { contactedWith: 'Jane', channel: 'WHATSAPP', outcome: 'ATTEMPTED' },
      user.cookie,
    )
    expect(attempt.status).toBe(201)
    expect((await attempt.json()).data.lead.stage).toBe('IN_SERVICE')

    // contato efetivo: a ação nunca faz o lead recuar
    const reached = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/contact-attempts`,
      { contactedWith: 'Jane', channel: 'WHATSAPP', outcome: 'REACHED' },
      user.cookie,
    )
    expect((await reached.json()).data.lead.stage).toBe('IN_SERVICE')

    // qualificação completa: o lead já passou de QUALIFIED e fica onde está
    const qualified = await putJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/qualification`,
      { decisionMakerName: 'Carlos', decisionMakerRole: 'CTO' },
      user.cookie,
    )
    expect((await qualified.json()).data.lead.stage).toBe('IN_SERVICE')

    // 04: reunião obrigatória antes da proposta
    const meeting = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/meetings`,
      {
        scheduledAt: new Date().toISOString(),
        format: 'ONLINE',
        interestDetails: 'Quer automatizar o funil',
        identifiedNeed: 'Falta de visibilidade',
      },
      user.cookie,
    )
    expect(meeting.status).toBe(201)
    expect((await meeting.json()).data.lead.stage).toBe('DEMO_SCHEDULED')

    // 04 -> 05: criar a proposta é a transição
    const proposal = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/proposal`,
      { name: 'Proposta Jane' },
      user.cookie,
    )
    expect(proposal.status).toBe(201)
    const proposalBody = await proposal.json()
    expect(proposalBody.data.lead.stage).toBe('PROPOSAL_SENT')
    const proposalId = proposalBody.data.proposal.id

    // 05: apresentação (termômetro de interesse)
    const presentation = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/proposal/${proposalId}/presentations`,
      {
        presentedAt: new Date().toISOString(),
        format: 'ONLINE',
        amount: 1500,
        interestLevel: 'HIGH',
        interactionsCount: 3,
      },
      user.cookie,
    )
    expect(presentation.status).toBe(201)

    // 05 -> 06: ganho, converte o lead em pessoa
    const closed = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/close-won`,
      {
        contractSignedAt: new Date().toISOString(),
        billingType: 'MONTHLY',
        closedAmount: 1500,
        contractSignedConfirmed: true,
      },
      user.cookie,
    )
    expect(closed.status).toBe(201)
    const closedBody = await closed.json()
    expect(closedBody.data.name).toBe('Jane Doe')

    const leadAfter = await (
      await getJson(
        `/api/workspaces/${workspace.id}/crm/leads/${leadId}`,
        user.cookie,
      )
    ).json()
    expect(leadAfter.data.stage).toBe('WON')
    expect(leadAfter.data.closeResult).toBe('WON')
    expect(leadAfter.data.convertedPersonId).toBe(closedBody.data.id)

    // Rota legada de conversão: idempotente, devolve a mesma pessoa.
    const converted = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/convert`,
      {},
      user.cookie,
    )
    expect(converted.status).toBe(200)
    expect((await converted.json()).data.id).toBe(closedBody.data.id)

    const people = await (
      await getJson(`/api/workspaces/${workspace.id}/crm/people`, user.cookie)
    ).json()
    expect(people.data).toHaveLength(1)
  })

  it('should register a meeting on a lead that has not been qualified yet', async () => {
    const { user, workspace } = await authenticatedOwner()
    const created = await (
      await postJson(
        `/api/workspaces/${workspace.id}/crm/leads`,
        { name: 'Jane Doe', emails: ['jane@acme.com'], source: 'Google Ads' },
        user.cookie,
      )
    ).json()

    const res = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${created.data.id}/meetings`,
      {
        scheduledAt: new Date().toISOString(),
        format: 'ONLINE',
        interestDetails: 'x',
        identifiedNeed: 'y',
      },
      user.cookie,
    )
    expect(res.status).toBe(201)
    expect((await res.json()).data.lead.stage).toBe('DEMO_SCHEDULED')
  })

  it('should not allow closing won without a proposal presentation', async () => {
    const { user, workspace } = await authenticatedOwner()
    const created = await (
      await postJson(
        `/api/workspaces/${workspace.id}/crm/leads`,
        { name: 'Jane Doe', emails: ['jane@acme.com'], source: 'Google Ads' },
        user.cookie,
      )
    ).json()

    const res = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${created.data.id}/close-won`,
      {
        contractSignedAt: new Date().toISOString(),
        billingType: 'MONTHLY',
        closedAmount: 1500,
        contractSignedConfirmed: true,
      },
      user.cookie,
    )
    expect(res.status).toBe(409)
  })

  it('should close an early-stage lead as lost without a presentation', async () => {
    const { user, workspace } = await authenticatedOwner()
    const created = await (
      await postJson(
        `/api/workspaces/${workspace.id}/crm/leads`,
        { name: 'Jane Doe', emails: ['jane@acme.com'], source: 'Google Ads' },
        user.cookie,
      )
    ).json()

    const res = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${created.data.id}/close-lost`,
      { lossReason: 'NO_RESPONSE' },
      user.cookie,
    )
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.data.stage).toBe('LOST')
    expect(body.data.closeResult).toBe('LOST')
    expect(body.data.lossReason).toBe('NO_RESPONSE')
    expect(body.data.lostReason).toBe('Ausência de retorno')
  })
})

describe('POST /api/workspaces/[id]/crm/leads/[leadId]/reopen', () => {
  async function lostLead(cookie: string, workspaceId: string) {
    const created = await (
      await postJson(
        `/api/workspaces/${workspaceId}/crm/leads`,
        { name: 'Jane Doe', emails: ['jane@acme.com'], source: 'Google Ads' },
        cookie,
      )
    ).json()
    await postJson(
      `/api/workspaces/${workspaceId}/crm/leads/${created.data.id}/close-lost`,
      { lossReason: 'NO_RESPONSE' },
      cookie,
    )
    return created.data.id as string
  }

  it('should reopen a lost lead into the configured stage and keep the history', async () => {
    const { user, workspace } = await authenticatedOwner()
    const leadId = await lostLead(user.cookie, workspace.id)

    const res = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/reopen`,
      { reason: 'Cliente voltou a responder' },
      user.cookie,
    )
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.data.stage).toBe('RECEIVED')
    expect(body.data.closeResult).toBeNull()
    expect(body.data.lostReason).toBeNull()
    expect(body.data.lossReason).toBeNull()
    expect(body.data.lossDetail).toBeNull()
    expect(body.data.lossResumeAt).toBeNull()

    const history = await getJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/reopenings`,
      user.cookie,
    )
    expect(history.status).toBe(200)
    const historyBody = await history.json()
    expect(historyBody.data).toHaveLength(1)
    expect(historyBody.data[0]).toMatchObject({
      reason: 'Cliente voltou a responder',
      previousLostReason: 'Ausência de retorno',
      toStage: 'RECEIVED',
    })
  })

  it('should require a reason', async () => {
    const { user, workspace } = await authenticatedOwner()
    const leadId = await lostLead(user.cookie, workspace.id)

    const res = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/reopen`,
      { reason: '' },
      user.cookie,
    )
    expect(res.status).toBe(422)
  })

  it('should refuse to reopen a lead that is not lost', async () => {
    const { user, workspace } = await authenticatedOwner()
    const created = await (
      await postJson(
        `/api/workspaces/${workspace.id}/crm/leads`,
        { name: 'Jane Doe', emails: ['jane@acme.com'], source: 'Google Ads' },
        user.cookie,
      )
    ).json()

    const res = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${created.data.id}/reopen`,
      { reason: 'Retomou' },
      user.cookie,
    )
    expect(res.status).toBe(409)
    const body = await res.json()
    expect(body.error.code).toBe('CRM_LEAD_REOPEN_NOT_ALLOWED')
  })
})

describe('CRM funnel stages through the leads API', () => {
  async function createLead(
    workspaceId: string,
    cookie: string,
    email = 'funnel@acme.com',
  ) {
    const created = await (
      await postJson(
        `/api/workspaces/${workspaceId}/crm/leads`,
        { name: 'Funnel Lead', emails: [email], source: 'Google Ads' },
        cookie,
      )
    ).json()
    return created.data.id as string
  }

  it('should serve leads on the new stages and reject the old ones as filter', async () => {
    const { user, workspace } = await authenticatedOwner()
    await createLead(workspace.id, user.cookie)

    const byNewStage = await getJson(
      `/api/workspaces/${workspace.id}/crm/leads?stage=RECEIVED`,
      user.cookie,
    )
    expect(byNewStage.status).toBe(200)
    expect((await byNewStage.json()).data).toHaveLength(1)

    for (const legacy of ['IN_CONTACT', 'OPPORTUNITY', 'PROPOSAL', 'CLOSED']) {
      const res = await getJson(
        `/api/workspaces/${workspace.id}/crm/leads?stage=${legacy}`,
        user.cookie,
      )
      expect(res.status).toBe(422)
    }
  })

  it('should move a lead manually to any stage and write a MANUAL event', async () => {
    const { user, workspace } = await authenticatedOwner()
    const leadId = await createLead(workspace.id, user.cookie)
    const base = `/api/workspaces/${workspace.id}/crm/leads/${leadId}`

    const moved = await patchJson(
      `${base}/stage`,
      { stage: 'NEGOTIATION' },
      user.cookie,
    )
    expect(moved.status).toBe(200)
    expect((await moved.json()).data.stage).toBe('NEGOTIATION')

    const history = await (
      await getJson(`${base}/stage-events`, user.cookie)
    ).json()
    expect(history.data).toHaveLength(1)
    expect(history.data[0]).toMatchObject({
      fromStage: 'RECEIVED',
      toStage: 'NEGOTIATION',
      mode: 'MANUAL',
      source: 'manual',
      actorId: user.id,
      revertedAt: null,
    })
  })

  it('should refuse a move to the current stage and an unknown stage', async () => {
    const { user, workspace } = await authenticatedOwner()
    const leadId = await createLead(workspace.id, user.cookie)
    const url = `/api/workspaces/${workspace.id}/crm/leads/${leadId}/stage`

    const same = await patchJson(url, { stage: 'RECEIVED' }, user.cookie)
    expect(same.status).toBe(409)
    expect((await same.json()).error.code).toBe(
      'CRM_LEAD_STAGE_TRANSITION_INVALID',
    )

    const unknown = await patchJson(url, { stage: 'CLOSED' }, user.cookie)
    expect(unknown.status).toBe(422)
  })

  it('should mark the lead WON with closeResult and LOST with a loss reason', async () => {
    const { user, workspace } = await authenticatedOwner()
    const won = await createLead(workspace.id, user.cookie, 'won@acme.com')
    const lost = await createLead(workspace.id, user.cookie, 'lost@acme.com')

    const wonRes = await patchJson(
      `/api/workspaces/${workspace.id}/crm/leads/${won}/stage`,
      { stage: 'WON' },
      user.cookie,
    )
    expect(wonRes.status).toBe(200)
    const wonBody = await wonRes.json()
    expect(wonBody.data).toMatchObject({ stage: 'WON', closeResult: 'WON' })
    expect(wonBody.data.convertedPersonId).toBeTruthy()

    const lostRes = await patchJson(
      `/api/workspaces/${workspace.id}/crm/leads/${lost}/stage`,
      { stage: 'LOST', lossReason: 'PRICE' },
      user.cookie,
    )
    expect((await lostRes.json()).data).toMatchObject({
      stage: 'LOST',
      closeResult: 'LOST',
      lossReason: 'PRICE',
      lostReason: 'Preço',
    })
  })

  it('should revert a manual move and refuse to revert it twice', async () => {
    const { user, workspace } = await authenticatedOwner()
    const leadId = await createLead(workspace.id, user.cookie)
    const base = `/api/workspaces/${workspace.id}/crm/leads/${leadId}`

    await patchJson(`${base}/stage`, { stage: 'WON' }, user.cookie)
    const [event] = (
      await (await getJson(`${base}/stage-events`, user.cookie)).json()
    ).data

    const reverted = await postJson(
      `${base}/stage-events/${event.id}/revert`,
      {},
      user.cookie,
    )
    expect(reverted.status).toBe(200)
    expect((await reverted.json()).data).toMatchObject({
      stage: 'RECEIVED',
      closeResult: null,
      convertedPersonId: null,
    })

    const again = await postJson(
      `${base}/stage-events/${event.id}/revert`,
      {},
      user.cookie,
    )
    expect(again.status).toBe(409)
    expect((await again.json()).error.code).toBe(
      'CRM_LEAD_STAGE_EVENT_NOT_REVERTIBLE',
    )

    const history = (
      await (await getJson(`${base}/stage-events`, user.cookie)).json()
    ).data
    expect(history).toHaveLength(2)
    expect(
      history.find((e: { id: string }) => e.id === event.id),
    ).toMatchObject({ revertedById: user.id })
    expect(history.some((e: { source: string }) => e.source === 'revert')).toBe(
      true,
    )
  })

  it('should answer 404 for an unknown stage event', async () => {
    const { user, workspace } = await authenticatedOwner()
    const leadId = await createLead(workspace.id, user.cookie)

    const res = await postJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/stage-events/nope/revert`,
      {},
      user.cookie,
    )
    expect(res.status).toBe(404)
    expect((await res.json()).error.code).toBe('CRM_LEAD_STAGE_EVENT_NOT_FOUND')
  })

  it('should log the stage change of a gated action as a MANUAL event', async () => {
    const { user, workspace } = await authenticatedOwner()
    const leadId = await createLead(workspace.id, user.cookie)
    const base = `/api/workspaces/${workspace.id}/crm/leads/${leadId}`

    await postJson(
      `${base}/contact-attempts`,
      { contactedWith: 'Jane', channel: 'PHONE', outcome: 'ATTEMPTED' },
      user.cookie,
    )
    const history = (
      await (await getJson(`${base}/stage-events`, user.cookie)).json()
    ).data
    expect(history[0]).toMatchObject({
      toStage: 'IN_SERVICE',
      mode: 'MANUAL',
      source: 'contact-attempt',
    })
  })

  it('should forbid a non-member from moving a lead', async () => {
    const { user, workspace } = await authenticatedOwner()
    const leadId = await createLead(workspace.id, user.cookie)
    const stranger = await createAuthenticatedUser()

    const res = await patchJson(
      `/api/workspaces/${workspace.id}/crm/leads/${leadId}/stage`,
      { stage: 'QUALIFIED' },
      stranger.cookie,
    )
    expect(res.status).toBe(403)
  })
})

const LOSS_REASONS = [
  ['PRICE', 'Preço'],
  ['COMPETITOR_HIRED', 'Contratação de concorrente'],
  ['NO_BUDGET', 'Falta de orçamento'],
  ['NO_INTEREST', 'Falta de interesse'],
  ['NO_RESPONSE', 'Ausência de retorno'],
  ['PRODUCT_MISMATCH', 'Produto incompatível com a necessidade'],
  ['PROJECT_CANCELED', 'Projeto cancelado'],
  ['PROJECT_POSTPONED', 'Projeto adiado'],
] as const

async function openLead(workspaceId: string, cookie: string, email: string) {
  const created = await (
    await postJson(
      `/api/workspaces/${workspaceId}/crm/leads`,
      { name: 'Loss Lead', emails: [email], source: 'Google Ads' },
      cookie,
    )
  ).json()
  return created.data.id as string
}

describe('closing a lead as lost needs one of the eight loss reasons', () => {
  it('should answer 422 without a reason, with free text or with an unknown reason', async () => {
    const { user, workspace } = await authenticatedOwner()
    const leadId = await openLead(workspace.id, user.cookie, 'a@acme.com')
    const url = `/api/workspaces/${workspace.id}/crm/leads/${leadId}/close-lost`

    for (const body of [
      {},
      { lostReason: 'Sem resposta' },
      { lossReason: 'Preço' },
      { lossReason: 'UNKNOWN' },
    ]) {
      const res = await postJson(url, body, user.cookie)
      expect(res.status).toBe(422)
    }

    const lead = await (
      await getJson(
        `/api/workspaces/${workspace.id}/crm/leads/${leadId}`,
        user.cookie,
      )
    ).json()
    expect(lead.data.stage).toBe('RECEIVED')
  })

  it.each(LOSS_REASONS)(
    'should close as lost with %s',
    async (lossReason, label) => {
      const { user, workspace } = await authenticatedOwner()
      const leadId = await openLead(workspace.id, user.cookie, 'b@acme.com')

      const res = await postJson(
        `/api/workspaces/${workspace.id}/crm/leads/${leadId}/close-lost`,
        { lossReason, lossDetail: '  Detalhes da perda  ' },
        user.cookie,
      )
      expect(res.status).toBe(201)
      expect((await res.json()).data).toMatchObject({
        stage: 'LOST',
        closeResult: 'LOST',
        lossReason,
        lossDetail: 'Detalhes da perda',
        lossResumeAt: null,
        lostReason: label,
      })
    },
  )

  it('should keep the resume date only for a postponed project', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/leads`
    const postponed = await openLead(workspace.id, user.cookie, 'c@acme.com')
    const priced = await openLead(workspace.id, user.cookie, 'd@acme.com')

    const first = await postJson(
      `${base}/${postponed}/close-lost`,
      { lossReason: 'PROJECT_POSTPONED', lossResumeAt: '2027-03-01' },
      user.cookie,
    )
    expect((await first.json()).data.lossResumeAt).toEqual(expect.any(String))

    const second = await postJson(
      `${base}/${priced}/close-lost`,
      { lossReason: 'PRICE', lossResumeAt: '2027-03-01' },
      user.cookie,
    )
    expect((await second.json()).data.lossResumeAt).toBeNull()
  })

  it('should require the reason when moving the stage to LOST', async () => {
    const { user, workspace } = await authenticatedOwner()
    const leadId = await openLead(workspace.id, user.cookie, 'e@acme.com')
    const url = `/api/workspaces/${workspace.id}/crm/leads/${leadId}/stage`

    const refused = await patchJson(url, { stage: 'LOST' }, user.cookie)
    expect(refused.status).toBe(422)

    const moved = await patchJson(
      url,
      { stage: 'LOST', lossReason: 'NO_BUDGET' },
      user.cookie,
    )
    expect(moved.status).toBe(200)
    expect((await moved.json()).data).toMatchObject({
      stage: 'LOST',
      lossReason: 'NO_BUDGET',
    })
  })

  it('should keep the previous reason in the reopening history and clear it on the lead', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/leads`
    const leadId = await openLead(workspace.id, user.cookie, 'f@acme.com')
    await postJson(
      `${base}/${leadId}/close-lost`,
      { lossReason: 'COMPETITOR_HIRED', lossDetail: 'Foi para a Acme' },
      user.cookie,
    )

    const reopened = await postJson(
      `${base}/${leadId}/reopen`,
      { reason: 'Voltou a conversar' },
      user.cookie,
    )
    expect((await reopened.json()).data).toMatchObject({
      lossReason: null,
      lossDetail: null,
    })

    const history = await (
      await getJson(`${base}/${leadId}/reopenings`, user.cookie)
    ).json()
    expect(history.data[0]).toMatchObject({
      previousLostReason: 'Contratação de concorrente',
    })
  })
})

describe('meetings of a lead in the demo stages', () => {
  const meeting = {
    scheduledAt: new Date().toISOString(),
    format: 'ONLINE',
    interestDetails: 'x',
    identifiedNeed: 'y',
  }

  it.each([
    ['QUALIFIED', 'DEMO_SCHEDULED', 1],
    ['IN_SERVICE', 'DEMO_SCHEDULED', 1],
    ['DEMO_SCHEDULED', 'DEMO_SCHEDULED', 1],
    ['DEMO_DONE', 'DEMO_DONE', 0],
  ] as const)(
    'should register a meeting on a %s lead and end on %s',
    async (from, to, movesToDemo) => {
      const { user, workspace } = await authenticatedOwner()
      const base = `/api/workspaces/${workspace.id}/crm/leads`
      const leadId = await openLead(workspace.id, user.cookie, 'g@acme.com')
      await patchJson(`${base}/${leadId}/stage`, { stage: from }, user.cookie)

      const res = await postJson(
        `${base}/${leadId}/meetings`,
        meeting,
        user.cookie,
      )
      expect(res.status).toBe(201)
      expect((await res.json()).data.lead.stage).toBe(to)

      const events = (
        await (
          await getJson(`${base}/${leadId}/stage-events`, user.cookie)
        ).json()
      ).data as { toStage: string; mode: string }[]
      expect(
        events.filter((event) => event.toStage === 'DEMO_SCHEDULED'),
      ).toHaveLength(movesToDemo)
      expect(events.every((event) => event.mode === 'MANUAL')).toBe(true)
    },
  )

  it('should move the lead to DEMO_DONE when the meeting is completed, once', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/leads`
    const leadId = await openLead(workspace.id, user.cookie, 'h@acme.com')
    await patchJson(
      `${base}/${leadId}/stage`,
      { stage: 'QUALIFIED' },
      user.cookie,
    )
    const registered = await (
      await postJson(`${base}/${leadId}/meetings`, meeting, user.cookie)
    ).json()
    const meetingId = registered.data.meeting.id as string

    for (let i = 0; i < 2; i++) {
      const done = await patchJson(
        `${base}/${leadId}/meetings/${meetingId}`,
        {},
        user.cookie,
      )
      expect(done.status).toBe(200)
    }

    const lead = await (await getJson(`${base}/${leadId}`, user.cookie)).json()
    expect(lead.data.stage).toBe('DEMO_DONE')
    const events = (
      await (
        await getJson(`${base}/${leadId}/stage-events`, user.cookie)
      ).json()
    ).data as { toStage: string }[]
    expect(
      events.filter((event) => event.toStage === 'DEMO_DONE'),
    ).toHaveLength(1)
  })

  it('should refuse a meeting on a closed lead', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/leads`
    const leadId = await openLead(workspace.id, user.cookie, 'i@acme.com')
    await postJson(
      `${base}/${leadId}/close-lost`,
      { lossReason: 'NO_INTEREST' },
      user.cookie,
    )

    const res = await postJson(
      `${base}/${leadId}/meetings`,
      meeting,
      user.cookie,
    )
    expect(res.status).toBe(409)
    expect((await res.json()).error.code).toBe('CRM_LEAD_ALREADY_CLOSED')
  })
})

describe('a lead that reaches WON becomes a customer and stays a lead', () => {
  async function customerOf(
    workspaceId: string,
    leadId: string,
    cookie: string,
  ) {
    const url = `/api/workspaces/${workspaceId}/crm/customers/by-lead/${leadId}`
    for (let attempt = 0; attempt < 40; attempt++) {
      const badge = (await (await getJson(url, cookie)).json()).data as {
        id: string
      } | null
      if (badge) return badge
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
    return null
  }

  it('should create the customer when the lead is moved manually to WON', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/leads`
    const leadId = await openLead(workspace.id, user.cookie, 'j@acme.com')

    const moved = await patchJson(
      `${base}/${leadId}/stage`,
      { stage: 'WON' },
      user.cookie,
    )
    expect(moved.status).toBe(200)

    const customer = await customerOf(workspace.id, leadId, user.cookie)
    expect(customer).toMatchObject({ status: 'ACTIVE' })

    const lead = await (await getJson(`${base}/${leadId}`, user.cookie)).json()
    expect(lead.data).toMatchObject({ stage: 'WON', closeResult: 'WON' })

    const list = await (
      await getJson(
        `/api/workspaces/${workspace.id}/crm/customers/records`,
        user.cookie,
      )
    ).json()
    expect(list.data.items).toHaveLength(1)
  })

  it('should not create a customer when the lead is lost', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/leads`
    const leadId = await openLead(workspace.id, user.cookie, 'k@acme.com')
    await postJson(
      `${base}/${leadId}/close-lost`,
      { lossReason: 'PRICE' },
      user.cookie,
    )
    await new Promise((resolve) => setTimeout(resolve, 1000))

    const badge = await (
      await getJson(
        `/api/workspaces/${workspace.id}/crm/customers/by-lead/${leadId}`,
        user.cookie,
      )
    ).json()
    expect(badge.data).toBeNull()
  })
})
