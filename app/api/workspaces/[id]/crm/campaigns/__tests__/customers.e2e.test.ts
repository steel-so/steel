import { describe, expect, it } from 'vitest'
import {
  authenticatedOwner,
  getJson,
  patchJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { prisma } from '@/src/lib/prisma'

const NO_BASE = { mailingListIds: [], allPeople: false, leadStages: [] }

async function seedCustomers(workspaceId: string, userId: string) {
  const product = await prisma.crmProduct.create({
    data: { workspaceId, name: 'Plano Pro', createdById: userId },
  })
  const make = async (
    name: string,
    email: string,
    status: 'ACTIVE' | 'INACTIVE',
  ) => {
    const person = await prisma.crmPerson.create({
      data: {
        workspaceId,
        createdById: userId,
        name,
        emails: [email],
        phones: ['11999990000'],
      },
    })
    return prisma.crmCustomer.create({
      data: { workspaceId, personId: person.id, status },
    })
  }
  const inactive = await make(
    'Ana Inativa',
    'ana.inativa@example.com',
    'INACTIVE',
  )
  const active = await make('Bia Ativa', 'bia.ativa@example.com', 'ACTIVE')
  await prisma.crmCustomerContract.create({
    data: {
      workspaceId,
      customerId: active.id,
      productId: product.id,
      name: 'Plano Pro',
      startDate: new Date(),
    },
  })
  return { product, inactive, active }
}

describe('/api/workspaces/[id]/crm/campaigns — customers', () => {
  it('should preview the audience with the customers filters', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/campaigns`
    const { product } = await seedCustomers(workspace.id, user.id)

    const all = await postJson(
      `${base}/audience-preview`,
      { audience: { ...NO_BASE, customers: {} }, whatsappEnabled: true },
      user.cookie,
    )
    expect(all.status).toBe(200)
    expect((await all.json()).data).toMatchObject({ total: 2 })

    const inactive = await postJson(
      `${base}/audience-preview`,
      {
        audience: { ...NO_BASE, customers: { statuses: ['INACTIVE'] } },
        whatsappEnabled: true,
      },
      user.cookie,
    )
    expect((await inactive.json()).data).toMatchObject({
      total: 1,
      email: { reachable: 1 },
      whatsapp: { reachable: 1 },
    })

    const byProduct = await postJson(
      `${base}/audience-preview`,
      {
        audience: { ...NO_BASE, customers: { productIds: [product.id] } },
      },
      user.cookie,
    )
    expect((await byProduct.json()).data).toMatchObject({ total: 1 })
  })

  it('should reject a product of another workspace', async () => {
    const { user, workspace } = await authenticatedOwner()
    const res = await postJson(
      `/api/workspaces/${workspace.id}/crm/campaigns/audience-preview`,
      {
        audience: { ...NO_BASE, customers: { productIds: ['nope'] } },
      },
      user.cookie,
    )
    expect(res.status).toBe(422)
  })

  it('should list the presets and create a relationship draft from one', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/campaigns`

    const list = await getJson(`${base}/presets`, user.cookie)
    expect(list.status).toBe(200)
    expect(
      (await list.json()).data.map((preset: { id: string }) => preset.id),
    ).toEqual(['winback-inactive', 'winback-expired-contract', 'at-risk'])

    const created = await postJson(
      `${base}/presets`,
      { presetId: 'winback-inactive' },
      user.cookie,
    )
    expect(created.status).toBe(201)
    const { id } = (await created.json()).data as { id: string }

    const found = (await (await getJson(`${base}/${id}`, user.cookie)).json())
      .data
    expect(found).toMatchObject({
      status: 'DRAFT',
      purpose: 'RELATIONSHIP',
      firstChannel: 'EMAIL',
      stopOnReply: true,
      audience: { customers: { statuses: ['INACTIVE'] } },
    })
  })

  it('should reject an unknown preset', async () => {
    const { user, workspace } = await authenticatedOwner()
    const res = await postJson(
      `/api/workspaces/${workspace.id}/crm/campaigns/presets`,
      { presetId: 'nope' },
      user.cookie,
    )
    expect(res.status).toBe(422)
  })

  it('should keep a customers audience on a saved draft', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/campaigns`
    const created = await postJson(base, { name: 'Clientes' }, user.cookie)
    const { id } = (await created.json()).data as { id: string }

    const saved = await patchJson(
      `${base}/${id}`,
      {
        audience: {
          ...NO_BASE,
          customers: { statuses: ['ACTIVE'], contractExpiringInDays: 30 },
        },
      },
      user.cookie,
    )
    expect(saved.status).toBe(200)
    expect((await saved.json()).data.audience.customers).toMatchObject({
      statuses: ['ACTIVE'],
      contractExpiringInDays: 30,
    })
  })

  it('should answer the recovery of a campaign with no customers', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/campaigns`
    const created = await postJson(base, { name: 'Vazia' }, user.cookie)
    const { id } = (await created.json()).data as { id: string }

    const res = await getJson(`${base}/${id}/recovery`, user.cookie)
    expect(res.status).toBe(200)
    expect((await res.json()).data).toMatchObject({
      enrolled: 0,
      recovered: 0,
      rate: null,
    })
  })
})
