import { describe, expect, it } from 'vitest'
import {
  authenticatedOwner,
  defaultHeaders,
  deleteJson,
  getJson,
  patchJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'

async function twoProducts() {
  const { user, workspace } = await authenticatedOwner()
  const base = `/api/workspaces/${workspace.id}/crm/products`
  const make = async (name: string) =>
    (await (await postJson(base, { name, unitPrice: 10 }, user.cookie)).json())
      .data as { id: string }
  const a = await make('Internet')
  const b = await make('VoIP')
  return { user, base, a, b }
}

describe('product relations routes', () => {
  it('should return 401 via middleware when unauthenticated', async () => {
    const res = await fetch(
      `${BASE_URL}/api/workspaces/x/crm/products/p/relations`,
      { headers: defaultHeaders },
    )
    expect(res.status).toBe(401)
  })

  it('should create, list, update and delete a relation', async () => {
    const { user, base, a, b } = await twoProducts()
    const url = `${base}/${a.id}/relations`

    const created = await postJson(
      url,
      {
        relatedProductId: b.id,
        relation: 'UPGRADE',
        minContractAgeDays: 90,
        note: 'Depois de 3 meses',
      },
      user.cookie,
    )
    expect(created.status).toBe(201)
    const relation = (await created.json()).data
    expect(relation).toMatchObject({
      productId: a.id,
      relatedProductId: b.id,
      relatedProductName: 'VoIP',
      relation: 'UPGRADE',
      minContractAgeDays: 90,
    })

    const listed = (await (await getJson(url, user.cookie)).json()).data
    expect(listed.map((r: { id: string }) => r.id)).toEqual([relation.id])

    const updated = await patchJson(
      `${url}/${relation.id}`,
      { relation: 'COMPLEMENT', minContractAgeDays: null },
      user.cookie,
    )
    expect(updated.status).toBe(200)
    expect((await updated.json()).data).toMatchObject({
      relation: 'COMPLEMENT',
      minContractAgeDays: null,
    })

    const removed = await deleteJson(`${url}/${relation.id}`, user.cookie)
    expect(removed.status).toBe(200)
    expect((await removed.json()).data).toEqual({ deleted: true })
    expect((await (await getJson(url, user.cookie)).json()).data).toEqual([])
  })

  it('should refuse a duplicate pair', async () => {
    const { user, base, a, b } = await twoProducts()
    const url = `${base}/${a.id}/relations`
    const body = { relatedProductId: b.id, relation: 'COMPLEMENT' }
    expect((await postJson(url, body, user.cookie)).status).toBe(201)
    const dup = await postJson(url, body, user.cookie)
    expect(dup.status).toBe(409)
    expect((await dup.json()).error.code).toBe('CRM_PRODUCT_RELATION_CONFLICT')
  })

  it('should 404 an unknown relation', async () => {
    const { user, base, a } = await twoProducts()
    const res = await patchJson(
      `${base}/${a.id}/relations/ghost`,
      { note: 'x' },
      user.cookie,
    )
    expect(res.status).toBe(404)
  })
})
