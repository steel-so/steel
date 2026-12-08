import { describe, expect, it } from 'vitest'
import {
  authenticatedOwner,
  createAuthenticatedUser,
  defaultHeaders,
  getJson,
  patchJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'

type Owner = Awaited<ReturnType<typeof authenticatedOwner>>

const DAY = 86_400_000
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString()

async function setup({ user, workspace }: Owner) {
  const base = `/api/workspaces/${workspace.id}/crm`
  const json = async (res: Response) => (await res.json()).data
  const company = await json(
    await postJson(`${base}/companies`, { name: 'Acme' }, user.cookie),
  )
  const customer = await json(
    await postJson(
      `${base}/customers/records`,
      { companyId: company.id, accountOwnerId: user.id },
      user.cookie,
    ),
  )
  const product = await json(
    await postJson(
      `${base}/products`,
      { name: 'Backup', unitPrice: 90, billingType: 'MONTHLY' },
      user.cookie,
    ),
  )
  const pipeline = await json(
    await postJson(`${base}/pipelines`, { name: 'Vendas' }, user.cookie),
  )
  const open = await json(
    await postJson(
      `${base}/pipelines/${pipeline.id}/stages`,
      { name: 'Negociação' },
      user.cookie,
    ),
  )
  const won = await json(
    await postJson(
      `${base}/pipelines/${pipeline.id}/stages`,
      { name: 'Ganho', category: 'WON' },
      user.cookie,
    ),
  )
  return { base, customer, product, pipeline, open, won, user, workspace }
}

type Ctx = Awaited<ReturnType<typeof setup>>

const customerOpps = (s: Ctx) =>
  `${s.base}/customers/${s.customer.id}/opportunities`
const contractsUrl = (s: Ctx) =>
  `${s.base}/customers/${s.customer.id}/contracts`

describe('customer growth routes', () => {
  it('should return 401 via middleware when unauthenticated', async () => {
    const res = await fetch(
      `${BASE_URL}/api/workspaces/some-id/crm/customers/renewals`,
      { headers: defaultHeaders },
    )
    expect(res.status).toBe(401)
  })

  it('should return 403 for a non-member', async () => {
    const { workspace } = await authenticatedOwner()
    const stranger = await createAuthenticatedUser()
    const res = await getJson(
      `/api/workspaces/${workspace.id}/crm/customers/renewals`,
      stranger.cookie,
    )
    expect(res.status).toBe(403)
  })

  it.each(['NEW_BUSINESS', 'UPSELL', 'CROSS_SELL'] as const)(
    'should create a %s opportunity for a customer',
    async (kind) => {
      const s = await setup(await authenticatedOwner())
      const res = await postJson(
        customerOpps(s),
        {
          kind,
          productId: s.product.id,
          pipelineId: s.pipeline.id,
          stageId: s.open.id,
        },
        s.user.cookie,
      )
      expect(res.status).toBe(201)

      const list = await (await getJson(customerOpps(s), s.user.cookie)).json()
      expect(list.data.items).toHaveLength(1)
      expect(list.data.items[0]).toMatchObject({
        kind,
        ownerId: s.user.id,
        productId: s.product.id,
        amount: 90,
      })
      expect(list.data.totals).toMatchObject({ count: 1, openValue: 90 })
    },
  )

  it('should let different kinds coexist but refuse a repeated one', async () => {
    const s = await setup(await authenticatedOwner())
    const body = (kind: string) => ({
      kind,
      productId: s.product.id,
      pipelineId: s.pipeline.id,
      stageId: s.open.id,
    })
    expect(
      (await postJson(customerOpps(s), body('UPSELL'), s.user.cookie)).status,
    ).toBe(201)
    expect(
      (await postJson(customerOpps(s), body('CROSS_SELL'), s.user.cookie))
        .status,
    ).toBe(201)
    const again = await postJson(customerOpps(s), body('UPSELL'), s.user.cookie)
    expect(again.status).toBe(409)
    expect((await again.json()).error.code).toBe(
      'CRM_OPPORTUNITY_DUPLICATE_PRODUCT',
    )
  })

  it('should extend the contract when a renewal is won', async () => {
    const s = await setup(await authenticatedOwner())
    const end = inDays(20)
    const contract = (
      await (
        await postJson(
          contractsUrl(s),
          {
            name: 'Plano Anual',
            productId: s.product.id,
            value: 1200,
            billingType: 'YEARLY',
            endDate: end,
            renewalDate: end,
          },
          s.user.cookie,
        )
      ).json()
    ).data

    const created = await postJson(
      customerOpps(s),
      {
        kind: 'RENEWAL',
        contractId: contract.id,
        pipelineId: s.pipeline.id,
        stageId: s.open.id,
      },
      s.user.cookie,
    )
    expect(created.status).toBe(201)
    const dealId = (await created.json()).data.id

    const moved = await patchJson(
      `${s.base}/opportunities/${dealId}`,
      { stageId: s.won.id },
      s.user.cookie,
    )
    expect(moved.status).toBe(200)

    const detail = await (
      await getJson(`${s.base}/customers/${s.customer.id}`, s.user.cookie)
    ).json()
    const renewed = detail.data.contracts.find(
      (c: { id: string }) => c.id === contract.id,
    )
    expect(renewed.renewalStatus).toBe('RENEWED')
    expect(new Date(renewed.endDate).getUTCFullYear()).toBe(
      new Date(end).getUTCFullYear() + 1,
    )
  })

  it('should list renewals in buckets with KPIs', async () => {
    const s = await setup(await authenticatedOwner())
    for (const [name, days, value] of [
      ['Vencido', -3, 100],
      ['Curto', 10, 200],
      ['Médio', 45, 300],
      ['Longo', 80, 400],
    ] as const) {
      await postJson(
        contractsUrl(s),
        { name, value, billingType: 'YEARLY', renewalDate: inDays(days) },
        s.user.cookie,
      )
    }
    const res = await getJson(`${s.base}/customers/renewals`, s.user.cookie)
    expect(res.status).toBe(200)
    const board = (await res.json()).data
    expect(board.rows.map((r: { bucket: string }) => r.bucket)).toEqual([
      'OVERDUE',
      'D0_30',
      'D31_60',
      'D61_90',
    ])
    expect(board.kpis.valueAtRisk).toBe(1000)

    const filtered = await (
      await getJson(`${s.base}/customers/renewals?bucket=D0_30`, s.user.cookie)
    ).json()
    expect(filtered.data.rows).toHaveLength(1)
  })

  it('should require a churn reason for a lost renewal', async () => {
    const s = await setup(await authenticatedOwner())
    const contract = (
      await (
        await postJson(
          contractsUrl(s),
          {
            name: 'Plano',
            value: 50,
            billingType: 'YEARLY',
            renewalDate: inDays(5),
          },
          s.user.cookie,
        )
      ).json()
    ).data
    const url = `${contractsUrl(s)}/${contract.id}/renewal`
    expect(
      (await patchJson(url, { renewalStatus: 'CHURNED' }, s.user.cookie))
        .status,
    ).toBe(422)
    const ok = await patchJson(
      url,
      { renewalStatus: 'CHURNED', churnReason: 'Preço' },
      s.user.cookie,
    )
    expect(ok.status).toBe(200)
    expect((await ok.json()).data).toMatchObject({
      renewalStatus: 'CHURNED',
      churnReason: 'Preço',
    })
  })

  it('should suggest products by manager rule and drop them once negotiated', async () => {
    const s = await setup(await authenticatedOwner())
    const other = (
      await (
        await postJson(
          `${s.base}/products`,
          { name: 'Wi-Fi', unitPrice: 30, billingType: 'MONTHLY' },
          s.user.cookie,
        )
      ).json()
    ).data
    await postJson(
      contractsUrl(s),
      {
        name: 'Backup',
        productId: s.product.id,
        value: 90,
        billingType: 'MONTHLY',
      },
      s.user.cookie,
    )
    await postJson(
      `${s.base}/products/${s.product.id}/relations`,
      { relatedProductId: other.id, relation: 'COMPLEMENT' },
      s.user.cookie,
    )
    const url = `${s.base}/customers/${s.customer.id}/recommendations`
    const list = (await (await getJson(url, s.user.cookie)).json()).data
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({
      productId: other.id,
      kind: 'CROSS_SELL',
      source: 'RULE',
      unitPrice: 30,
    })

    await postJson(
      customerOpps(s),
      {
        kind: 'CROSS_SELL',
        productId: other.id,
        pipelineId: s.pipeline.id,
        stageId: s.open.id,
      },
      s.user.cookie,
    )
    expect((await (await getJson(url, s.user.cookie)).json()).data).toEqual([])
  })
})
