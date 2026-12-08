import { describe, expect, it } from 'vitest'
import {
  authenticatedOwner,
  getJson,
  patchJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { prisma } from '@/src/lib/prisma'

async function draft(base: string, cookie: string, name: string) {
  const created = await postJson(base, { name }, cookie)
  expect(created.status).toBe(201)
  return (await created.json()).data as { id: string }
}

describe('/api/workspaces/[id]/crm/campaigns — send rules', () => {
  it('should start with sales, e-mail first and no attempt cap', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/campaigns`
    const { id } = await draft(base, user.cookie, 'Padrão')

    const found = (await (await getJson(`${base}/${id}`, user.cookie)).json())
      .data
    expect(found).toMatchObject({
      purpose: 'SALES',
      firstChannel: 'EMAIL',
      maxAttemptsPerLead: null,
      stopOnReply: true,
      productId: null,
      fallbackCampaignId: null,
      fallbackAfterDays: null,
    })
  })

  it('should save and return the send rules', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/campaigns`
    const nurture = await draft(base, user.cookie, 'Nutrição')
    await patchJson(
      `${base}/${nurture.id}`,
      { purpose: 'RELATIONSHIP' },
      user.cookie,
    )
    const { id } = await draft(base, user.cookie, 'Vendas')
    const product = await prisma.crmProduct.create({
      data: {
        workspaceId: workspace.id,
        name: 'Plano Pro',
        createdById: user.id,
      },
    })

    const saved = await patchJson(
      `${base}/${id}`,
      {
        firstChannel: 'WHATSAPP',
        whatsappDelayHours: 48,
        maxAttemptsPerLead: 3,
        stopOnReply: false,
        productId: product.id,
        fallbackCampaignId: nurture.id,
        fallbackAfterDays: 14,
      },
      user.cookie,
    )

    expect(saved.status).toBe(200)
    expect((await saved.json()).data).toMatchObject({
      firstChannel: 'WHATSAPP',
      whatsappDelayHours: 48,
      maxAttemptsPerLead: 3,
      stopOnReply: false,
      productId: product.id,
      fallbackCampaignId: nurture.id,
      fallbackAfterDays: 14,
    })
  })

  it('should offer products and relationship campaigns as options', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/campaigns`
    const nurture = await draft(base, user.cookie, 'Nutrição')
    await patchJson(
      `${base}/${nurture.id}`,
      { purpose: 'RELATIONSHIP' },
      user.cookie,
    )
    await draft(base, user.cookie, 'Vendas')
    const product = await prisma.crmProduct.create({
      data: {
        workspaceId: workspace.id,
        name: 'Plano Pro',
        createdById: user.id,
      },
    })

    const options = (
      await (await getJson(`${base}/options`, user.cookie)).json()
    ).data

    expect(options.products).toEqual([{ id: product.id, name: 'Plano Pro' }])
    expect(options.relationshipCampaigns).toEqual([
      { id: nurture.id, name: 'Nutrição' },
    ])
  })

  it('should reject invalid send rules', async () => {
    const { user, workspace } = await authenticatedOwner()
    const base = `/api/workspaces/${workspace.id}/crm/campaigns`
    const { id } = await draft(base, user.cookie, 'Inválida')

    for (const body of [
      { maxAttemptsPerLead: 0 },
      { maxAttemptsPerLead: 51 },
      { fallbackAfterDays: 0 },
      { firstChannel: 'SMS' },
      { purpose: 'OTHER' },
    ]) {
      const res = await patchJson(`${base}/${id}`, body, user.cookie)
      expect(res.status).toBe(422)
    }
  })
})
