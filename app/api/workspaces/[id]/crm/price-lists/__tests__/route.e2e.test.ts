import { describe, expect, it } from 'vitest'
import {
  authenticatedOwner,
  createAuthenticatedUser,
  defaultHeaders,
  getJson,
  postJson,
  putJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'

const crm = (workspaceId: string) => `/api/workspaces/${workspaceId}/crm`

async function seedPlan(
  workspaceId: string,
  cookie: string,
  body: Record<string, unknown> = {},
) {
  const res = await postJson(
    `${crm(workspaceId)}/products`,
    {
      name: 'Plano Pro',
      kind: 'PLAN',
      billingType: 'MONTHLY',
      unitPrice: 100,
      ...body,
    },
    cookie,
  )
  expect(res.status).toBe(201)
  return (await res.json()).data as { id: string }
}

describe('GET /api/workspaces/[id]/crm/price-lists', () => {
  it('returns 401 via middleware when unauthenticated', async () => {
    const res = await fetch(
      `${BASE_URL}/api/workspaces/some-id/crm/price-lists`,
      { headers: defaultHeaders },
    )
    expect(res.status).toBe(401)
  })

  it('returns 403 for a user outside the workspace', async () => {
    const { workspace } = await authenticatedOwner()
    const stranger = await createAuthenticatedUser()
    const res = await getJson(
      `${crm(workspace.id)}/price-lists`,
      stranger.cookie,
    )
    expect(res.status).toBe(403)
  })
})

describe('plan products', () => {
  it('creates a plan with a billing period and rejects a one-time plan', async () => {
    const { user, workspace } = await authenticatedOwner()

    const plan = await seedPlan(workspace.id, user.cookie)
    expect(plan.id).toBeTruthy()

    const invalid = await postJson(
      `${crm(workspace.id)}/products`,
      { name: 'Plano avulso', kind: 'PLAN' },
      user.cookie,
    )
    expect(invalid.status).toBe(422)
  })
})

describe('price list resolution', () => {
  it('defaults the unit price to the price list and falls back to the catalog', async () => {
    const { user, workspace } = await authenticatedOwner()
    const plan = await seedPlan(workspace.id, user.cookie)
    const other = await seedPlan(workspace.id, user.cookie, {
      name: 'Plano Básico',
      sku: 'BAS-1',
      unitPrice: 40,
    })

    const created = await postJson(
      `${crm(workspace.id)}/price-lists`,
      { name: 'Parceiros' },
      user.cookie,
    )
    expect(created.status).toBe(201)
    const list = (await created.json()).data as { id: string }

    const saved = await putJson(
      `${crm(workspace.id)}/price-lists/${list.id}/items`,
      { items: [{ productId: plan.id, price: 79.9 }] },
      user.cookie,
    )
    expect(saved.status).toBe(200)

    const res = await getJson(
      `${crm(workspace.id)}/price-lists/resolve?priceListId=${list.id}&productIds=${plan.id},${other.id}`,
      user.cookie,
    )
    expect(res.status).toBe(200)
    const prices = (await res.json()).data as {
      productId: string
      unitPrice: number
      source: string
    }[]
    const byProduct = new Map(prices.map((p) => [p.productId, p]))
    expect(byProduct.get(plan.id)).toMatchObject({
      unitPrice: 79.9,
      source: 'PRICE_LIST',
    })
    expect(byProduct.get(other.id)).toMatchObject({
      unitPrice: 40,
      source: 'CATALOG',
    })
  })

  it('rejects prices for a product outside the workspace', async () => {
    const { user, workspace } = await authenticatedOwner()
    const created = await postJson(
      `${crm(workspace.id)}/price-lists`,
      { name: 'Vazia' },
      user.cookie,
    )
    const list = (await created.json()).data as { id: string }

    const res = await putJson(
      `${crm(workspace.id)}/price-lists/${list.id}/items`,
      { items: [{ productId: 'does-not-exist', price: 1 }] },
      user.cookie,
    )
    expect(res.status).toBe(422)
  })
})
