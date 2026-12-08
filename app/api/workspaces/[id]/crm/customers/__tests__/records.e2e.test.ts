import { describe, expect, it } from 'vitest'
import {
  addMember,
  authenticatedOwner,
  defaultHeaders,
  deleteJson,
  getJson,
  patchJson,
  postJson,
  putJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'

type Owner = Awaited<ReturnType<typeof authenticatedOwner>>

const records = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/customers/records`
const customerPath = (workspaceId: string, customerId: string) =>
  `/api/workspaces/${workspaceId}/crm/customers/${customerId}`

/** Walks a lead through the six stages and closes it as won. */
async function wonLead(
  { user, workspace }: Owner,
  body: Record<string, unknown> = {},
) {
  const base = `/api/workspaces/${workspace.id}/crm/leads`
  const lead = (
    await (
      await postJson(
        base,
        {
          name: 'Jane Doe',
          emails: ['jane@acme.com'],
          phones: ['81999990000'],
          company: 'Acme',
          source: 'Google Ads',
          ...body,
        },
        user.cookie,
      )
    ).json()
  ).data as { id: string }

  await postJson(
    `${base}/${lead.id}/contact-attempts`,
    { contactedWith: 'Jane', channel: 'WHATSAPP', outcome: 'ATTEMPTED' },
    user.cookie,
  )
  await postJson(
    `${base}/${lead.id}/contact-attempts`,
    { contactedWith: 'Jane', channel: 'WHATSAPP', outcome: 'REACHED' },
    user.cookie,
  )
  await putJson(
    `${base}/${lead.id}/qualification`,
    { decisionMakerName: 'Carlos', decisionMakerRole: 'CTO' },
    user.cookie,
  )
  await postJson(
    `${base}/${lead.id}/meetings`,
    {
      scheduledAt: new Date().toISOString(),
      format: 'ONLINE',
      interestDetails: 'Quer internet dedicada',
      identifiedNeed: 'Link estável',
    },
    user.cookie,
  )
  const proposal = await (
    await postJson(
      `${base}/${lead.id}/proposal`,
      { name: 'Proposta Jane' },
      user.cookie,
    )
  ).json()
  await postJson(
    `${base}/${lead.id}/proposal/${proposal.data.proposal.id}/presentations`,
    {
      presentedAt: new Date().toISOString(),
      format: 'ONLINE',
      amount: 1500,
      interestLevel: 'HIGH',
      interactionsCount: 3,
    },
    user.cookie,
  )
  const closed = await postJson(
    `${base}/${lead.id}/close-won`,
    {
      contractSignedAt: new Date().toISOString(),
      billingType: 'MONTHLY',
      closedAmount: 1500,
      contractSignedConfirmed: true,
    },
    user.cookie,
  )
  expect(closed.status).toBe(201)
  return lead.id
}

async function dealWithItems({ user, workspace }: Owner, leadId: string) {
  const base = `/api/workspaces/${workspace.id}/crm`
  const pipeline = (
    await (
      await postJson(`${base}/pipelines`, { name: 'Vendas' }, user.cookie)
    ).json()
  ).data
  const stage = (
    await (
      await postJson(
        `${base}/pipelines/${pipeline.id}/stages`,
        { name: 'Ganho' },
        user.cookie,
      )
    ).json()
  ).data
  const deal = (
    await (
      await postJson(
        `${base}/opportunities`,
        {
          name: 'Internet Acme',
          pipelineId: pipeline.id,
          stageId: stage.id,
          leadId,
        },
        user.cookie,
      )
    ).json()
  ).data
  for (const item of [
    { name: 'Plano 500MB', unitPrice: 120, billingType: 'MONTHLY' },
    { name: 'Instalação', unitPrice: 300, billingType: 'ONE_TIME' },
  ]) {
    const res = await postJson(
      `${base}/opportunities/${deal.id}/line-items`,
      { quantity: 1, ...item },
      user.cookie,
    )
    expect(res.status).toBe(201)
  }
  return deal.id as string
}

describe('customer records routes', () => {
  it('should return 401 via middleware when unauthenticated', async () => {
    const res = await fetch(
      `${BASE_URL}/api/workspaces/some-id/crm/customers/records`,
      { headers: defaultHeaders },
    )
    expect(res.status).toBe(401)
  })

  it('should create, read, update, list by status and delete a customer', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm`
    const person = (
      await (
        await postJson(
          `${base}/people`,
          { name: 'Maria Souza', emails: ['maria@acme.com'] },
          user.cookie,
        )
      ).json()
    ).data

    const created = await postJson(
      records(workspace.id),
      { personId: person.id, accountOwnerId: user.id },
      user.cookie,
    )
    expect(created.status).toBe(201)
    const customer = (await created.json()).data
    expect(customer).toMatchObject({
      name: 'Maria Souza',
      email: 'maria@acme.com',
      status: 'ACTIVE',
      accountOwnerId: user.id,
      contracts: [],
      sourceLead: null,
    })

    const again = await postJson(
      records(workspace.id),
      { personId: person.id },
      user.cookie,
    )
    expect(again.status).toBe(409)
    expect((await again.json()).error.code).toBe('CRM_CUSTOMER_CONFLICT')

    const empty = await postJson(records(workspace.id), {}, user.cookie)
    expect(empty.status).toBe(422)

    const one = await getJson(
      customerPath(workspace.id, customer.id),
      user.cookie,
    )
    expect(one.status).toBe(200)
    expect((await one.json()).data.id).toBe(customer.id)

    const edited = await patchJson(
      customerPath(workspace.id, customer.id),
      { accountOwnerId: null },
      user.cookie,
    )
    expect(edited.status).toBe(200)
    expect((await edited.json()).data.accountOwnerId).toBeNull()

    const listed = await (
      await getJson(records(workspace.id), user.cookie)
    ).json()
    expect(listed.data.counts).toEqual({ all: 1, active: 1, inactive: 0 })
    expect(listed.data.items.map((c: { id: string }) => c.id)).toEqual([
      customer.id,
    ])

    const found = await (
      await getJson(`${records(workspace.id)}?q=maria`, user.cookie)
    ).json()
    expect(found.data.items).toHaveLength(1)

    const removed = await deleteJson(
      customerPath(workspace.id, customer.id),
      user.cookie,
    )
    expect(removed.status).toBe(200)
    expect(
      (await getJson(customerPath(workspace.id, customer.id), user.cookie))
        .status,
    ).toBe(404)
  })

  it('should toggle the status with a reason and filter by it', async () => {
    const { user, workspace } = await authenticatedOwner()
    const company = (
      await (
        await postJson(
          `/api/workspaces/${workspace.id}/crm/companies`,
          { name: 'Globex' },
          user.cookie,
        )
      ).json()
    ).data
    const customer = (
      await (
        await postJson(
          records(workspace.id),
          { companyId: company.id },
          user.cookie,
        )
      ).json()
    ).data
    const statusUrl = `${customerPath(workspace.id, customer.id)}/status`

    const noReason = await patchJson(
      statusUrl,
      { status: 'INACTIVE' },
      user.cookie,
    )
    expect(noReason.status).toBe(422)

    const off = await patchJson(
      statusUrl,
      { status: 'INACTIVE', reason: 'Cancelou o plano' },
      user.cookie,
    )
    expect(off.status).toBe(200)
    expect((await off.json()).data).toMatchObject({
      status: 'INACTIVE',
      statusReason: 'Cancelou o plano',
      statusAuto: false,
    })

    const inactive = await (
      await getJson(`${records(workspace.id)}?status=INACTIVE`, user.cookie)
    ).json()
    expect(inactive.data.items).toHaveLength(1)
    expect(inactive.data.counts).toEqual({ all: 1, active: 0, inactive: 1 })
    const active = await (
      await getJson(`${records(workspace.id)}?status=ACTIVE`, user.cookie)
    ).json()
    expect(active.data.items).toHaveLength(0)

    const on = await patchJson(statusUrl, { status: 'ACTIVE' }, user.cookie)
    expect(on.status).toBe(200)
    expect((await on.json()).data.status).toBe('ACTIVE')
  })

  it('should manage the contracts and surface them in the list columns', async () => {
    const { user, workspace } = await authenticatedOwner()
    const company = (
      await (
        await postJson(
          `/api/workspaces/${workspace.id}/crm/companies`,
          { name: 'Initech' },
          user.cookie,
        )
      ).json()
    ).data
    const customer = (
      await (
        await postJson(
          records(workspace.id),
          { companyId: company.id },
          user.cookie,
        )
      ).json()
    ).data
    const contractsUrl = `${customerPath(workspace.id, customer.id)}/contracts`

    const invalid = await postJson(
      contractsUrl,
      {
        name: 'Plano',
        startDate: '2026-12-10',
        endDate: '2026-12-01',
      },
      user.cookie,
    )
    expect(invalid.status).toBe(422)

    const renewal = new Date(Date.now() + 20 * 86_400_000).toISOString()
    const created = await postJson(
      contractsUrl,
      {
        name: 'Internet 500MB',
        value: 120,
        billingType: 'MONTHLY',
        renewalDate: renewal,
        autoRenew: true,
      },
      user.cookie,
    )
    expect(created.status).toBe(201)
    const contract = (await created.json()).data
    expect(contract).toMatchObject({
      name: 'Internet 500MB',
      value: 120,
      status: 'ACTIVE',
      dueAt: renewal,
    })

    const row = (
      await (await getJson(records(workspace.id), user.cookie)).json()
    ).data.items[0]
    expect(row).toMatchObject({
      products: ['Internet 500MB'],
      activeContracts: 1,
      mrr: 120,
      totalValue: 120,
      nextDueAt: renewal,
    })

    const listedContracts = await (
      await getJson(contractsUrl, user.cookie)
    ).json()
    expect(listedContracts.data).toHaveLength(1)

    const canceled = await patchJson(
      `${contractsUrl}/${contract.id}`,
      { status: 'CANCELED' },
      user.cookie,
    )
    expect(canceled.status).toBe(200)
    const after = (
      await (await getJson(records(workspace.id), user.cookie)).json()
    ).data.items[0]
    expect(after).toMatchObject({ products: [], activeContracts: 0, mrr: 0 })

    const removed = await deleteJson(
      `${contractsUrl}/${contract.id}`,
      user.cookie,
    )
    expect(removed.status).toBe(200)
    expect(
      (
        await patchJson(
          `${contractsUrl}/${contract.id}`,
          { value: 1 },
          user.cookie,
        )
      ).status,
    ).toBe(404)
  })

  it('should bring an inactive customer back when a live contract is added', async () => {
    const { user, workspace } = await authenticatedOwner()
    const person = (
      await (
        await postJson(
          `/api/workspaces/${workspace.id}/crm/people`,
          { name: 'Rui' },
          user.cookie,
        )
      ).json()
    ).data
    const customer = (
      await (
        await postJson(
          records(workspace.id),
          { personId: person.id },
          user.cookie,
        )
      ).json()
    ).data
    await patchJson(
      `${customerPath(workspace.id, customer.id)}/status`,
      { status: 'INACTIVE', reason: 'Pausa' },
      user.cookie,
    )

    await postJson(
      `${customerPath(workspace.id, customer.id)}/contracts`,
      { name: 'Plano', value: 50, billingType: 'MONTHLY' },
      user.cookie,
    )

    const after = await (
      await getJson(customerPath(workspace.id, customer.id), user.cookie)
    ).json()
    expect(after.data).toMatchObject({
      status: 'ACTIVE',
      statusReason: 'Contrato ativo',
      statusAuto: true,
    })
  })

  it('should not let another workspace read or change the customer', async () => {
    const owner = await authenticatedOwner()
    const outsider = await authenticatedOwner()
    const person = (
      await (
        await postJson(
          `/api/workspaces/${owner.workspace.id}/crm/people`,
          { name: 'Ana' },
          owner.user.cookie,
        )
      ).json()
    ).data
    const customer = (
      await (
        await postJson(
          records(owner.workspace.id),
          { personId: person.id },
          owner.user.cookie,
        )
      ).json()
    ).data

    expect(
      (
        await getJson(
          customerPath(owner.workspace.id, customer.id),
          outsider.user.cookie,
        )
      ).status,
    ).toBe(403)
    expect(
      (
        await getJson(
          customerPath(outsider.workspace.id, customer.id),
          outsider.user.cookie,
        )
      ).status,
    ).toBe(404)
  })

  it('should let a viewer read but not change customers', async () => {
    const { user, workspace } = await authenticatedOwner()
    const viewer = await addMember(workspace.id, 'VIEWER')
    const person = (
      await (
        await postJson(
          `/api/workspaces/${workspace.id}/crm/people`,
          { name: 'Bia' },
          user.cookie,
        )
      ).json()
    ).data

    expect((await getJson(records(workspace.id), viewer.cookie)).status).toBe(
      200,
    )
    expect(
      (
        await postJson(
          records(workspace.id),
          { personId: person.id },
          viewer.cookie,
        )
      ).status,
    ).toBe(403)
  })
})

/** The customer the sale-confirmed hook registers a moment after the lead is won. */
async function hookCustomerOf({ user, workspace }: Owner, leadId: string) {
  const url = `/api/workspaces/${workspace.id}/crm/customers/by-lead/${leadId}`
  for (let attempt = 0; attempt < 40; attempt++) {
    const badge = (await (await getJson(url, user.cookie)).json()).data as {
      id: string
    } | null
    if (badge) return badge.id
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error('The won lead never got its customer')
}

describe('lead to customer', () => {
  it('should turn a won lead into a customer once and keep the lead as it was', async () => {
    const owner = await authenticatedOwner()
    const { user, workspace } = owner
    const base = `/api/workspaces/${workspace.id}/crm`
    const leadId = await wonLead(owner)
    const dealId = await dealWithItems(owner, leadId)
    const before = (
      await (await getJson(`${base}/leads/${leadId}`, user.cookie)).json()
    ).data

    const hookCustomerId = await hookCustomerOf(owner, leadId)

    const first = await postJson(
      `${base}/customers/from-lead`,
      { leadId, opportunityId: dealId },
      user.cookie,
    )
    expect(first.status).toBe(200)
    const { customerId, created } = (await first.json()).data
    expect(customerId).toBe(hookCustomerId)
    expect(created).toBe(false)

    const second = await postJson(
      `${base}/customers/from-lead`,
      { leadId, opportunityId: dealId },
      user.cookie,
    )
    expect(second.status).toBe(200)
    expect((await second.json()).data).toEqual({ customerId, created: false })

    const detail = (
      await (
        await getJson(customerPath(workspace.id, customerId), user.cookie)
      ).json()
    ).data
    expect(detail).toMatchObject({
      name: 'Jane Doe',
      companyName: 'Acme',
      status: 'ACTIVE',
      sourceLeadId: leadId,
      sourceLead: { id: leadId, name: 'Jane Doe', closeResult: 'WON' },
      activeContracts: 2,
      mrr: 120,
      totalValue: 420,
    })
    expect(
      detail.contracts.map((c: { name: string }) => c.name).sort(),
    ).toEqual(['Instalação', 'Plano 500MB'])

    const people = (await (await getJson(`${base}/people`, user.cookie)).json())
      .data
    expect(people).toHaveLength(1)
    const companies = (
      await (await getJson(`${base}/companies`, user.cookie)).json()
    ).data
    expect(companies).toHaveLength(1)
    expect(
      (await (await getJson(records(workspace.id), user.cookie)).json()).data
        .items,
    ).toHaveLength(1)

    const lead = (
      await (await getJson(`${base}/leads/${leadId}`, user.cookie)).json()
    ).data
    expect(lead).toEqual(before)

    const badge = await (
      await getJson(`${base}/customers/by-lead/${leadId}`, user.cookie)
    ).json()
    expect(badge.data).toEqual({ id: customerId, status: 'ACTIVE' })
  })

  it('should refuse a lead that was not won', async () => {
    const { user, workspace } = await authenticatedOwner()
    const lead = (
      await (
        await postJson(
          `/api/workspaces/${workspace.id}/crm/leads`,
          { name: 'Frio', emails: ['frio@acme.com'], source: 'Google Ads' },
          user.cookie,
        )
      ).json()
    ).data

    const res = await postJson(
      `/api/workspaces/${workspace.id}/crm/customers/from-lead`,
      { leadId: lead.id },
      user.cookie,
    )
    expect(res.status).toBe(409)

    const badge = await (
      await getJson(
        `/api/workspaces/${workspace.id}/crm/customers/by-lead/${lead.id}`,
        user.cookie,
      )
    ).json()
    expect(badge.data).toBeNull()
  })

  it('should reactivate an inactive customer on a new won deal', async () => {
    const owner = await authenticatedOwner()
    const { user, workspace } = owner
    const base = `/api/workspaces/${workspace.id}/crm`
    const leadId = await wonLead(owner)
    const customerId = await hookCustomerOf(owner, leadId)
    await patchJson(
      `${customerPath(workspace.id, customerId)}/status`,
      { status: 'INACTIVE', reason: 'Sem uso' },
      user.cookie,
    )

    const again = await postJson(
      `${base}/customers/from-lead`,
      { leadId },
      user.cookie,
    )
    expect((await again.json()).data.created).toBe(false)

    const detail = await (
      await getJson(customerPath(workspace.id, customerId), user.cookie)
    ).json()
    expect(detail.data.status).toBe('ACTIVE')
  })
})
