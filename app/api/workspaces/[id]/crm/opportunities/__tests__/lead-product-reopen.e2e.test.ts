import { describe, expect, it } from 'vitest'
import {
  authenticatedOwner,
  createAuthenticatedUser,
  getJson,
  patchJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'

type Owner = Awaited<ReturnType<typeof authenticatedOwner>>

async function seedFunnel(owner: Owner) {
  const { user, workspace } = owner
  const base = `/api/workspaces/${workspace.id}/crm`
  const pipeline = await (
    await postJson(`${base}/pipelines`, { name: 'Vendas' }, user.cookie)
  ).json()
  const pipelineId: string = pipeline.data.id
  const stage = async (name: string, category: 'OPEN' | 'WON' | 'LOST') =>
    (
      await (
        await postJson(
          `${base}/pipelines/${pipelineId}/stages`,
          { name, category },
          user.cookie,
        )
      ).json()
    ).data.id as string
  return {
    pipelineId,
    openId: await stage('Novo', 'OPEN'),
    open2Id: await stage('Proposta', 'OPEN'),
    lostId: await stage('Perdido', 'LOST'),
  }
}

async function seedLead(owner: Owner, name = 'Jane Doe') {
  const res = await postJson(
    `/api/workspaces/${owner.workspace.id}/crm/leads`,
    { name, emails: [`${name.replace(/\s/g, '')}@acme.com`], source: 'site' },
    owner.user.cookie,
  )
  return (await res.json()).data.id as string
}

async function seedProduct(owner: Owner, name: string) {
  const res = await postJson(
    `/api/workspaces/${owner.workspace.id}/crm/products`,
    { name, unitPrice: 100 },
    owner.user.cookie,
  )
  return (await res.json()).data.id as string
}

const oppUrl = (owner: Owner, suffix = '') =>
  `/api/workspaces/${owner.workspace.id}/crm/opportunities${suffix}`

describe('opportunities with a lead', () => {
  it('creates an opportunity linked to the lead and lists it by leadId', async () => {
    const owner = await authenticatedOwner()
    const { pipelineId, openId } = await seedFunnel(owner)
    const leadId = await seedLead(owner)

    const res = await postJson(
      oppUrl(owner),
      { name: 'Plano Pro', pipelineId, stageId: openId, leadId },
      owner.user.cookie,
    )

    expect(res.status).toBe(201)
    expect((await res.json()).data.leadId).toBe(leadId)

    const listed = await (
      await getJson(oppUrl(owner, `?leadId=${leadId}`), owner.user.cookie)
    ).json()
    expect(listed.data).toHaveLength(1)
  })

  it('rejects a lead that does not exist in the workspace', async () => {
    const owner = await authenticatedOwner()
    const { pipelineId, openId } = await seedFunnel(owner)

    const res = await postJson(
      oppUrl(owner),
      { name: 'X', pipelineId, stageId: openId, leadId: 'ghost-lead' },
      owner.user.cookie,
    )

    expect(res.status).toBe(404)
  })

  it('rejects a lead from another workspace', async () => {
    const owner = await authenticatedOwner()
    const stranger = await authenticatedOwner()
    const { pipelineId, openId } = await seedFunnel(owner)
    const foreignLead = await seedLead(stranger, 'Outro Lead')

    const res = await postJson(
      oppUrl(owner),
      { name: 'X', pipelineId, stageId: openId, leadId: foreignLead },
      owner.user.cookie,
    )

    expect(res.status).toBe(404)
  })

  it('allows two opportunities for the same lead with different products', async () => {
    const owner = await authenticatedOwner()
    const { pipelineId, openId } = await seedFunnel(owner)
    const leadId = await seedLead(owner)
    const internet = await seedProduct(owner, 'Internet')
    const voip = await seedProduct(owner, 'VoIP')

    for (const productId of [internet, voip]) {
      const res = await postJson(
        oppUrl(owner),
        {
          name: `Neg ${productId}`,
          pipelineId,
          stageId: openId,
          leadId,
          productId,
        },
        owner.user.cookie,
      )
      expect(res.status).toBe(201)
    }

    const listed = await (
      await getJson(oppUrl(owner, `?leadId=${leadId}`), owner.user.cookie)
    ).json()
    expect(listed.data).toHaveLength(2)
  })
})

describe('one open opportunity per lead and product', () => {
  it('refuses the second with 409 and accepts it with allowDuplicateProduct', async () => {
    const owner = await authenticatedOwner()
    const { pipelineId, openId } = await seedFunnel(owner)
    const leadId = await seedLead(owner)
    const productId = await seedProduct(owner, 'Internet')
    const payload = { pipelineId, stageId: openId, leadId, productId }

    expect(
      (
        await postJson(
          oppUrl(owner),
          { ...payload, name: 'Primeiro' },
          owner.user.cookie,
        )
      ).status,
    ).toBe(201)

    const refused = await postJson(
      oppUrl(owner),
      { ...payload, name: 'Segundo' },
      owner.user.cookie,
    )
    expect(refused.status).toBe(409)
    expect((await refused.json()).error.code).toBe(
      'CRM_OPPORTUNITY_DUPLICATE_PRODUCT',
    )

    const forced = await postJson(
      oppUrl(owner),
      { ...payload, name: 'Segundo', allowDuplicateProduct: true },
      owner.user.cookie,
    )
    expect(forced.status).toBe(201)
  })

  it('sets the primary product from the first line item and filters by product', async () => {
    const owner = await authenticatedOwner()
    const { pipelineId, openId } = await seedFunnel(owner)
    const productId = await seedProduct(owner, 'Internet')
    const other = await seedProduct(owner, 'VoIP')

    const created = await (
      await postJson(
        oppUrl(owner),
        {
          name: 'Com item',
          pipelineId,
          stageId: openId,
          lineItems: [{ productId }],
        },
        owner.user.cookie,
      )
    ).json()
    expect(created.data.productId).toBe(productId)

    await postJson(
      oppUrl(owner),
      { name: 'Outro produto', pipelineId, stageId: openId, productId: other },
      owner.user.cookie,
    )

    const filtered = await (
      await getJson(oppUrl(owner, `?productId=${productId}`), owner.user.cookie)
    ).json()
    expect(filtered.data.map((o: { name: string }) => o.name)).toEqual([
      'Com item',
    ])
  })
})

describe('loss reason', () => {
  it('returns 422 when moving to a LOST stage without a reason', async () => {
    const owner = await authenticatedOwner()
    const { pipelineId, openId, lostId } = await seedFunnel(owner)
    const created = await (
      await postJson(
        oppUrl(owner),
        { name: 'Vai perder', pipelineId, stageId: openId },
        owner.user.cookie,
      )
    ).json()

    const res = await patchJson(
      oppUrl(owner, `/${created.data.id}`),
      { stageId: lostId },
      owner.user.cookie,
    )

    expect(res.status).toBe(422)
    expect((await res.json()).error.code).toBe(
      'CRM_OPPORTUNITY_LOSS_REASON_REQUIRED',
    )
  })

  it('stores the reason, detail and resume date when moving to LOST', async () => {
    const owner = await authenticatedOwner()
    const { pipelineId, openId, lostId } = await seedFunnel(owner)
    const created = await (
      await postJson(
        oppUrl(owner),
        { name: 'Adiado', pipelineId, stageId: openId },
        owner.user.cookie,
      )
    ).json()

    const res = await patchJson(
      oppUrl(owner, `/${created.data.id}`),
      {
        stageId: lostId,
        lossReason: 'PROJECT_POSTPONED',
        lossDetail: 'Volta em março',
        lossResumeAt: '2027-03-01',
      },
      owner.user.cookie,
    )

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.data.lossReason).toBe('PROJECT_POSTPONED')
    expect(body.data.lossDetail).toBe('Volta em março')
    expect(body.data.lossResumeAt).toContain('2027-03-01')

    const byReason = await (
      await getJson(
        oppUrl(owner, '?lossReason=PROJECT_POSTPONED'),
        owner.user.cookie,
      )
    ).json()
    expect(byReason.data).toHaveLength(1)
  })
})

describe('reopen', () => {
  async function lostOpportunity(owner: Owner) {
    const funnel = await seedFunnel(owner)
    const created = await (
      await postJson(
        oppUrl(owner),
        {
          name: 'Perdida',
          pipelineId: funnel.pipelineId,
          stageId: funnel.openId,
        },
        owner.user.cookie,
      )
    ).json()
    await patchJson(
      oppUrl(owner, `/${created.data.id}`),
      { stageId: funnel.lostId, lossReason: 'PRICE' },
      owner.user.cookie,
    )
    return { ...funnel, opportunityId: created.data.id as string }
  }

  it('moves a lost opportunity to the first open stage, clears the loss and keeps the history', async () => {
    const owner = await authenticatedOwner()
    const { opportunityId, openId, lostId } = await lostOpportunity(owner)

    const res = await postJson(
      oppUrl(owner, `/${opportunityId}/reopen`),
      { reason: 'Cliente pediu nova proposta' },
      owner.user.cookie,
    )

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.data.stageId).toBe(openId)
    expect(body.data.lossReason).toBeNull()

    const history = await (
      await getJson(
        oppUrl(owner, `/${opportunityId}/reopenings`),
        owner.user.cookie,
      )
    ).json()
    expect(history.data).toHaveLength(1)
    expect(history.data[0]).toMatchObject({
      reason: 'Cliente pediu nova proposta',
      previousStageId: lostId,
      toStageId: openId,
      previousLossReason: 'PRICE',
    })
  })

  it('reopens into a chosen open stage', async () => {
    const owner = await authenticatedOwner()
    const { opportunityId, open2Id } = await lostOpportunity(owner)

    const res = await postJson(
      oppUrl(owner, `/${opportunityId}/reopen`),
      { reason: 'Voltou', stageId: open2Id },
      owner.user.cookie,
    )

    expect(res.status).toBe(200)
    expect((await res.json()).data.stageId).toBe(open2Id)
  })

  it('refuses an opportunity that is not lost with 409', async () => {
    const owner = await authenticatedOwner()
    const { pipelineId, openId } = await seedFunnel(owner)
    const created = await (
      await postJson(
        oppUrl(owner),
        { name: 'Aberta', pipelineId, stageId: openId },
        owner.user.cookie,
      )
    ).json()

    const res = await postJson(
      oppUrl(owner, `/${created.data.id}/reopen`),
      { reason: 'Sem sentido' },
      owner.user.cookie,
    )

    expect(res.status).toBe(409)
    expect((await res.json()).error.code).toBe(
      'CRM_OPPORTUNITY_REOPEN_NOT_ALLOWED',
    )
  })

  it('requires a reason', async () => {
    const owner = await authenticatedOwner()
    const { opportunityId } = await lostOpportunity(owner)

    const res = await postJson(
      oppUrl(owner, `/${opportunityId}/reopen`),
      { reason: '  ' },
      owner.user.cookie,
    )

    expect(res.status).toBe(422)
  })

  it('returns 403 for a user outside the workspace', async () => {
    const owner = await authenticatedOwner()
    const { opportunityId } = await lostOpportunity(owner)
    const stranger = await createAuthenticatedUser()

    const res = await postJson(
      oppUrl(owner, `/${opportunityId}/reopen`),
      { reason: 'x' },
      stranger.cookie,
    )

    expect(res.status).toBe(403)
  })
})
